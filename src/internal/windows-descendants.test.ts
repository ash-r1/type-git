import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { isGitBackgroundProcess } from './process-tree.js';
import {
  spawnMark,
  WINDOWS_BACKGROUND_FUNCTION,
  windowsCleanerEnv,
  windowsDescendantStopArgs,
  windowsDescendantStopScript,
  windowsPowerShellPath,
} from './windows-descendants.js';

describe('windowsDescendantStopScript', () => {
  it('interpolates the pid and the FILETIME bounds, opening 20 ms before the spawn', () => {
    const script = windowsDescendantStopScript(4242, 1_000, 2_000);
    expect(script).toContain('$root = [uint32]4242');
    // (980 ms + 11644473600000 ms) * 10000
    expect(script).toContain('FromFileTimeUtc([long]116444736009800000)');
    expect(script).toContain('FromFileTimeUtc([long]116444736020000000)');
    // Ends a process only through a handle, after checking its creation time again.
    expect(script).toContain('Stop-Process -InputObject $pr -Force');
    expect(script).not.toContain('Stop-Process -Id');
    expect(script).not.toContain('taskkill');
  });

  it('refuses a pid or a time that is not a number it can interpolate', () => {
    for (const pid of [0, -1, 1.5, Number.NaN]) {
      expect(() => windowsDescendantStopScript(pid, 0, 0)).toThrow(TypeError);
    }
    expect(() => windowsDescendantStopScript(1, Number.NaN, 0)).toThrow(TypeError);
    expect(() => windowsDescendantStopScript(1, 0, Number.POSITIVE_INFINITY)).toThrow(TypeError);
    expect(() => windowsDescendantStopScript(1, 10, 5)).toThrow(TypeError);
  });
});

describe('windowsDescendantStopArgs', () => {
  it('passes the script as UTF-16LE base64 to -EncodedCommand', () => {
    const args = windowsDescendantStopArgs(
      7,
      { wall: 10, monotonic: 100 },
      { wall: 20, monotonic: 110 },
    );
    expect(args.slice(0, 4)).toEqual([
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
    ]);
    const decoded = Buffer.from(args[4] ?? '', 'base64').toString('utf16le');
    expect(decoded).toBe(windowsDescendantStopScript(7, 10, 20));
  });

  it('refuses when the wall clock moved apart from the monotonic clock since the spawn', () => {
    const spawned = { wall: 1_000_000, monotonic: 50 };
    // Set back by a year (as fake timers can), or forward by two seconds.
    expect(() =>
      windowsDescendantStopArgs(7, spawned, { wall: 1_000_000 - 3.15e10, monotonic: 60 }),
    ).toThrow(TypeError);
    expect(() => windowsDescendantStopArgs(7, spawned, { wall: 1_002_010, monotonic: 60 })).toThrow(
      TypeError,
    );
    // A small drift is accepted; the window never closes before it opens.
    const args = windowsDescendantStopArgs(7, spawned, { wall: 999_990, monotonic: 60 });
    const decoded = Buffer.from(args[4] ?? '', 'base64').toString('utf16le');
    expect(decoded).toBe(windowsDescendantStopScript(7, 1_000_000, 1_000_000));
  });

  it('reads both clocks when no time is given', () => {
    expect(windowsDescendantStopArgs(7, spawnMark())).toHaveLength(5);
  });
});

describe('windowsCleanerEnv', () => {
  it('replaces PSModulePath under any case and keeps the rest', () => {
    expect(
      windowsCleanerEnv(
        { Path: 'C:\\bin', PSMODULEPATH: 'C:\\pwsh7', psmodulepath: 'x', EMPTY: undefined },
        'C:\\Windows',
      ),
    ).toEqual({
      Path: 'C:\\bin',
      PSModulePath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules',
    });
    expect(windowsCleanerEnv({ PSModulePath: 'x' }, 'relative')).toEqual({});
  });
});

describe('windowsPowerShellPath', () => {
  it('builds the System32 path from an absolute drive path', () => {
    expect(windowsPowerShellPath('C:\\Windows')).toBe(
      'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    );
    expect(windowsPowerShellPath('D:\\WINNT\\')).toBe(
      'D:\\WINNT\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    );
  });

  it('refuses a missing, relative or quoted value', () => {
    for (const value of [
      undefined,
      '',
      'Windows',
      '\\\\server\\share',
      'C:\\Win"dows',
      'C:\\a\nb',
    ]) {
      expect(windowsPowerShellPath(value)).toBeUndefined();
    }
  });
});

const LINE_BREAK = /\r?\n/;

describe.runIf(process.platform === 'win32')('the PowerShell script on Windows', () => {
  const powershell = `${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
  // -EncodedCommand, as the adapters run it (`-Command -` reads a multi-line function differently).
  const run = (script: string): string =>
    execFileSync(
      powershell,
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        Buffer.from(script, 'utf16le').toString('base64'),
      ],
      { encoding: 'utf8', windowsHide: true },
    );

  it('decides as isGitBackgroundProcess does', () => {
    const cases: [name: string, commandLine: string, argv: string[]][] = [
      [
        'git.exe',
        'git fsmonitor--daemon run --detach --ipc-threads=4',
        ['git', 'fsmonitor--daemon'],
      ],
      [
        'git.exe',
        '"C:\\Program Files\\Git\\mingw64\\bin\\git.exe" maintenance run --auto --no-quiet --detach',
        ['git', 'maintenance', 'run', '--auto', '--no-quiet', '--detach'],
      ],
      [
        'git.exe',
        'git maintenance run --auto --no-detach',
        ['git', 'maintenance', 'run', '--no-detach'],
      ],
      [
        'git-credential-cache--daemon.exe',
        'git-credential-cache--daemon s',
        ['git-credential-cache--daemon', 's'],
      ],
      [
        'git.exe',
        '"C:\\Git\\cmd\\git.exe" fetch origin fsmonitor--daemon',
        ['git', 'fetch', 'origin'],
      ],
      [
        'git-remote-https.exe',
        'git-remote-https origin https://e/x',
        ['git-remote-https', 'origin'],
      ],
      ['node.exe', 'node fsmonitor--daemon', ['node', 'fsmonitor--daemon']],
      ['git.exe', '', []],
    ];
    const lines = cases.map(
      ([name, commandLine]) =>
        `Test-Background ([pscustomobject]@{ Name = '${name}'; CommandLine = '${commandLine.replaceAll("'", "''")}' })`,
    );
    const output = run([...WINDOWS_BACKGROUND_FUNCTION, ...lines].join('\n'))
      .trim()
      .split(LINE_BREAK);
    expect(output).toEqual(
      cases.map(([, , argv]) => (isGitBackgroundProcess(argv, true) ? 'True' : 'False')),
    );
  });

  it('runs without an error when the process has no descendants', () => {
    // A pid no process holds: the script lists the processes and ends none.
    const args = windowsDescendantStopArgs(4_294_967_291, spawnMark());
    const output = execFileSync(powershell, args, { encoding: 'utf8', windowsHide: true });
    expect(output).toBe('');
  });
});
