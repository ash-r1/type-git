import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { isGitBackgroundProcess } from './process-tree.js';
import {
  LIST_ATTEMPTS,
  LIST_TIMEOUT_SECONDS,
  spawnMark,
  WINDOWS_BACKGROUND_FUNCTION,
  WINDOWS_LIST_FUNCTION,
  WINDOWS_SELECT_FUNCTION,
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

  it('lists the processes through Get-ProcessList, retrying a slow or failed listing', () => {
    const script = windowsDescendantStopScript(4242, 1_000, 2_000);
    expect(script).toContain(`$all = @(Get-ProcessList ${LIST_ATTEMPTS} ${LIST_TIMEOUT_SECONDS})`);
    expect(script.match(/Get-CimInstance/g)).toHaveLength(1);
    // The Windows adapter tests wait this long (plus margin) for the cleaner.
    expect(LIST_ATTEMPTS * LIST_TIMEOUT_SECONDS).toBeLessThanOrEqual(60);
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

  it('takes both windows when the wall clock moved apart from the monotonic clock', () => {
    const spawned = { wall: 1_000_000, monotonic: 50 };
    // The times the script holds, back in milliseconds since 1970.
    const windows = (now: { wall: number; monotonic: number }): string[] => {
      const lines = Buffer.from(windowsDescendantStopArgs(7, spawned, now)[4] ?? '', 'base64')
        .toString('utf16le')
        .split('\n');
      return [
        ...['from', 'to', 'from2', 'to2', 'spawned'].map((name) => {
          const line = lines.find((l) => l.startsWith(`$${name} = [DateTime]`)) ?? '';
          const ticks = BigInt(/\[long\](\d+)/.exec(line)?.[1] ?? '0');
          return `${name} ${Number(ticks / 10_000n - 11_644_473_600_000n)}`;
        }),
        lines.find((l) => l.startsWith('$deep = ')) ?? '',
      ];
    };
    // Set forward by two seconds during a 10 ms run: the window of the stamps before the change
    // and the one of the stamps after it, and only the root's children (the change may have been
    // a step back and a larger one forward).
    expect(windows({ wall: 1_002_010, monotonic: 60 })).toEqual([
      'from 999980',
      'to 1000010',
      'from2 1001980',
      'to2 1002010',
      'spawned 1000000',
      '$deep = [bool]0',
    ]);
    // Set back by two seconds during a ten-second run: only the stamps between the spawn and the
    // stop, which lie in both windows the change can leave, and only the root's children, as
    // stamps no longer follow the order of creation.
    expect(windows({ wall: 1_008_000, monotonic: 10_050 })).toEqual([
      'from 999980',
      'to 1008000',
      'from2 999980',
      'to2 1008000',
      'spawned 1000000',
      '$deep = [bool]0',
    ]);
    // Set back by ten seconds during a 10 ms run: the stop is stamped before the spawn, none.
    expect(windows({ wall: 990_010, monotonic: 60 })).toEqual([
      'from 999980',
      'to 990010',
      'from2 999980',
      'to2 990010',
      'spawned 1000000',
      '$deep = [bool]0',
    ]);
    // A small drift is taken as none; the window never closes before it opens.
    const args = windowsDescendantStopArgs(7, spawned, { wall: 999_990, monotonic: 60 });
    const decoded = Buffer.from(args[4] ?? '', 'base64').toString('utf16le');
    expect(decoded).toBe(windowsDescendantStopScript(7, 1_000_000, 1_000_000));
    expect(decoded).toContain('$deep = [bool]1');
  });

  it('refuses a Date that is not the built-in one, as fake timers install', () => {
    const builtIn = globalThis.Date;
    globalThis.Date = class extends builtIn {} as DateConstructor;
    try {
      expect(() =>
        windowsDescendantStopArgs(7, { wall: 10, monotonic: 100 }, { wall: 20, monotonic: 110 }),
      ).toThrow(TypeError);
    } finally {
      globalThis.Date = builtIn;
    }
  });

  it('refuses a negative elapsed time', () => {
    expect(() => windowsDescendantStopScript(7, 10, 20, -1)).toThrow(TypeError);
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

  it('selects only the processes created while Git held the pid, and their descendants', () => {
    // [pid, parent pid, name, command line, created (ms after the spawn) or null for no time]
    const processes: [number, number, string, string, number | null][] = [
      [1001, 1000, 'git-remote-https.exe', 'git-remote-https origin https://e/x', 100],
      [1002, 1001, 'ssh.exe', 'ssh e', 200],
      // Within the creation lag: Git (the cmd\git.exe wrapper's child) is taken, nothing else.
      [1003, 1000, 'git.exe', 'git fetch', -10],
      [1004, 1000, 'helper.exe', 'helper', -10],
      // Created before the window or after the stop: children of other holders of the pid.
      [1005, 1000, 'git.exe', 'git fetch', -1000],
      [1006, 1000, 'git.exe', 'git fetch', 11_000],
      // Older than the parent it names: a child of an earlier holder of that pid.
      [1007, 1001, 'git.exe', 'git fetch', 50],
      // Git's background process and its descendant stay.
      [1008, 1000, 'git.exe', 'git fsmonitor--daemon run --detach', 300],
      [1009, 1008, 'git.exe', 'git fetch', 400],
      [1010, 1000, 'git.exe', 'git fetch', null],
    ];
    const objects = processes.map(([pid, ppid, name, commandLine, created]) => {
      const date = created === null ? '$null' : `$spawned.AddMilliseconds(${created})`;
      return (
        `[pscustomobject]@{ ProcessId = ${pid}; ParentProcessId = ${ppid}; Name = '${name}'; ` +
        `CommandLine = '${commandLine}'; CreationDate = ${date} }`
      );
    });
    const output = run(
      [
        ...WINDOWS_BACKGROUND_FUNCTION,
        ...WINDOWS_SELECT_FUNCTION,
        '$spawned = [DateTime]::FromFileTimeUtc([long]133000000000000000)',
        `$all = @(${objects.join(', ')})`,
        '$to = $spawned.AddMilliseconds(10000)',
        '$found = @(Select-Descendants $all ([uint32]1000) ($spawned.AddMilliseconds(-20)) $to ' +
          '($spawned.AddMilliseconds(-20)) $to $spawned $true)',
        "$found -join ','",
      ].join('\n'),
    );
    expect(output.trim()).toBe('1001,1003,1002');
    // After the clock was set back, a process older by its stamp than the parent it names may be
    // younger in fact, and one younger by its stamp a process of an earlier holder of that pid:
    // only the root's children are taken.
    const shallow = run(
      [
        ...WINDOWS_BACKGROUND_FUNCTION,
        ...WINDOWS_SELECT_FUNCTION,
        '$spawned = [DateTime]::FromFileTimeUtc([long]133000000000000000)',
        `$all = @(${objects.join(', ')})`,
        '$to = $spawned.AddMilliseconds(10000)',
        '$found = @(Select-Descendants $all ([uint32]1000) ($spawned.AddMilliseconds(-20)) $to ' +
          '($spawned.AddMilliseconds(-20)) $to $spawned $false)',
        "$found -join ','",
      ].join('\n'),
    );
    expect(shallow.trim()).toBe('1001,1003');
  });

  it('takes both windows after the clock was set forward, and nothing between them', () => {
    // Set forward by 5 s during a 1 s run: stamps before the change lie in [0, 1 s], after it in
    // [5 s, 6 s] (ms after the spawn); the stop is stamped at 6 s. No pid is a multiple of 4, as
    // every Windows pid is: the script skips its own pid, which could be one of them.
    const processes: [number, string, number][] = [
      [1001, 'helper.exe', 500],
      [1002, 'helper.exe', 3000],
      [1003, 'helper.exe', 5500],
      [1005, 'git.exe', -10],
      [1006, 'helper.exe', -10],
      [1007, 'git.exe', 7000],
    ];
    const objects = processes.map(
      ([pid, name, created]) =>
        `[pscustomobject]@{ ProcessId = ${pid}; ParentProcessId = 1000; Name = '${name}'; ` +
        `CommandLine = '${name}'; CreationDate = $spawned.AddMilliseconds(${created}) }`,
    );
    const output = run(
      [
        ...WINDOWS_BACKGROUND_FUNCTION,
        ...WINDOWS_SELECT_FUNCTION,
        '$spawned = [DateTime]::FromFileTimeUtc([long]133000000000000000)',
        `$all = @(${objects.join(', ')})`,
        '$found = @(Select-Descendants $all ([uint32]1000) ($spawned.AddMilliseconds(-20)) ' +
          '($spawned.AddMilliseconds(1000)) ($spawned.AddMilliseconds(4980)) ' +
          '($spawned.AddMilliseconds(6000)) $spawned $true)',
        "$found -join ','",
      ].join('\n'),
    );
    expect(output.trim()).toBe('1001,1003,1005');
  });

  it('retries a listing that fails, and fails only when every attempt does', () => {
    // A function named Get-CimInstance takes the place of the cmdlet: it fails `$failures` times,
    // then returns one process.
    const fake = (failures: number): string =>
      [
        '$calls = 0',
        'function Get-CimInstance {',
        '  $script:calls += 1',
        `  if ($script:calls -le ${failures}) { throw 'Timeout: WMI is starting' }`,
        "  return [pscustomobject]@{ ProcessId = 7; ParentProcessId = 1; Name = 'x.exe' }",
        '}',
        ...WINDOWS_LIST_FUNCTION,
        'try {',
        '  $all = @(Get-ProcessList 3 1)',
        "  Write-Output ('listed ' + $all.Count + ' after ' + $calls + ' ' + $all[0].ProcessId)",
        "} catch { Write-Output ('failed after ' + $calls + ': ' + $_) }",
      ].join('\n');
    expect(run(fake(0)).trim()).toBe('listed 1 after 1 7');
    expect(run(fake(2)).trim()).toBe('listed 1 after 3 7');
    expect(run(fake(3)).trim()).toBe('failed after 3: Timeout: WMI is starting');
  });

  it('runs without an error when the process has no descendants', () => {
    // A pid no process holds: the script lists the processes and ends none.
    const args = windowsDescendantStopArgs(4_294_967_291, spawnMark());
    const output = execFileSync(powershell, args, { encoding: 'utf8', windowsHide: true });
    expect(output).toBe('');
  });
});
