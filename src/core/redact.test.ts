/**
 * Credentials in the argv that errors and audit events report are replaced by `***`.
 */

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { NodeFsAdapter } from '../adapters/node/fs.js';
import type { ExecAdapter, SpawnOptions } from './adapters.js';
import { cloneConfigArgs } from './clone-config.js';
import { checkedConfigKey } from './operands.js';
import {
  listsSecretConfig,
  messageLines,
  redactArgv,
  redactArgvWord,
  redactMessageUrls,
  redactStdout,
  redactText,
} from './redact.js';
import type { AuditEvent } from './types.js';
import { GitArgumentError, GitError } from './types.js';

describe('redactArgvWord', () => {
  it('replaces the user information of a URL', () => {
    expect(redactArgvWord('https://user:secret@example.com/repo.git')).toBe(
      'https://***@example.com/repo.git',
    );
    expect(redactArgvWord('https://token@example.com/repo.git')).toBe(
      'https://***@example.com/repo.git',
    );
    expect(redactArgvWord('remote.origin.url=ssh://git:pw@example.com/r')).toBe(
      'remote.origin.url=ssh://***@example.com/r',
    );
  });

  it('replaces http.extraHeader values, also for a URL-specific key', () => {
    expect(redactArgvWord('http.extraHeader=Authorization: Bearer abc')).toBe(
      'http.extraHeader=***',
    );
    expect(redactArgvWord('http.https://example.com/.extraheader=Authorization: Basic x')).toBe(
      'http.https://example.com/.extraheader=***',
    );
  });

  it('covers a password that contains @ and a joined -c or --config word', () => {
    expect(redactArgvWord('https://user:p@ss@example.com/r')).toBe('https://***@example.com/r');
    expect(redactArgvWord('--config=http.extraHeader=Authorization: x')).toBe(
      '--config=http.extraHeader=***',
    );
    expect(redactArgvWord('-chttp.extraheader=Authorization: x')).toBe('-chttp.extraheader=***');
    expect(redactArgvWord('--config-env=http.extraheader=VAR')).toBe(
      '--config-env=http.extraheader=VAR',
    );
  });

  it('covers a password with an unencoded slash and abbreviated or clustered options', () => {
    expect(redactArgvWord('https://ci:abc/def==@example.com/repo.git')).toBe(
      'https://***@example.com/repo.git',
    );
    expect(redactArgvWord('https://example.com:8443/repo.git')).toBe(
      'https://example.com:8443/repo.git',
    );
    expect(redactArgvWord('--confi=http.extraHeader=A: s')).toBe('--confi=http.extraHeader=***');
    expect(redactArgvWord('-qchttp.extraHeader=A: s')).toBe('-qchttp.extraHeader=***');
  });

  it('keeps positions when case folding changes the length', () => {
    expect(redactArgvWord('http.https://İİİ.example/.extraHeader=SECRET')).toBe(
      'http.https://İİİ.example/.extraHeader=***',
    );
  });

  it('hides everything up to the last @ of a URL, which can be more than its credentials', () => {
    expect(redactArgvWord('https://gerrit.example.com:8443/a/user@example.com/repo.git')).toBe(
      'https://***@example.com/repo.git',
    );
    expect(redactArgvWord('--grep=http://localhost:3000/a@b')).toBe('--grep=http://***@b');
    expect(redactArgvWord('https://[::1]:8080/r')).toBe('https://[::1]:8080/r');
  });

  it('reads long words in linear time', () => {
    for (const word of [
      'a'.repeat(200_000),
      'http.'.repeat(40_000),
      'a://'.repeat(50_000),
      'a://b:'.repeat(40_000),
      `http.${'x.'.repeat(100_000)}`,
    ]) {
      const start = performance.now();
      redactArgvWord(word);
      expect(performance.now() - start).toBeLessThan(500);
    }
  });

  it('leaves other words unchanged', () => {
    for (const word of [
      'git@example.com:repo.git',
      'https://example.com/a',
      'user.email=a@example.com',
      '--depth=1',
    ]) {
      expect(redactArgvWord(word)).toBe(word);
    }
  });

  it('replaces every word after a separate http.extraHeader key, and --value patterns', () => {
    expect(
      redactArgv(['config', '--replace-all', 'http.extraHeader', 'Authorization: new', 'old']),
    ).toEqual(['config', '--replace-all', 'http.extraHeader', '***', '***']);
    expect(redactArgv(['config', '--value=old', '--unset', 'http.extraHeader'])).toEqual([
      'config',
      '--value=***',
      '--unset',
      'http.extraHeader',
    ]);
    expect(redactArgv(['config', '--val=old', '--value', 'old', 'http.extraHeader', 'n'])).toEqual([
      'config',
      '--val=***',
      '--value',
      '***',
      'http.extraHeader',
      '***',
    ]);
  });

  it('returns a copy', () => {
    const argv = ['clone', 'https://u:p@example.com/r'];
    expect(redactArgv(argv)).toEqual(['clone', 'https://***@example.com/r']);
    expect(argv[1]).toBe('https://u:p@example.com/r');
  });
});

describe('reported argv', () => {
  it('redacts GitError.context.argv and audit events, and spawns the original words', async () => {
    const spawned: SpawnOptions[] = [];
    const exec: ExecAdapter = {
      getCapabilities: () => ({
        canSpawnProcess: true,
        canReadEnv: true,
        canWriteTemp: true,
        supportsAbortSignal: true,
        supportsKillSignal: true,
        runtime: 'node',
      }),
      spawn: async (options) => {
        spawned.push(options);
        return { stdout: '', stderr: 'fatal: failed\n', exitCode: 128, aborted: false };
      },
    };
    const events: AuditEvent[] = [];
    const git = {
      runtime: { exec, fs: new NodeFsAdapter() },
      audit: { onAudit: (event: AuditEvent) => events.push(event) },
    };
    const url = 'https://user:secret@example.com/repo.git';
    const error = await tg
      .clone(git, url, join(tmpdir(), 'type-git-redact-target-missing'), {
        config: { 'http.extraHeader': 'Authorization: Bearer secret' },
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect(JSON.stringify((error as GitError).context)).not.toContain('secret');
    expect(events.length).toBeGreaterThan(0);
    expect(JSON.stringify(events.map((event) => event.argv))).not.toContain('secret');
    expect(spawned.some((options) => options.argv.includes(url))).toBe(true);
  });
});

describe('redactArgv with a word that ends like an extraHeader key', () => {
  it('redacts an assignment whose value ends in .extraheader, and a URL in a bare key', () => {
    expect(
      redactArgv(['-c', 'http.extraHeader=Authorization: Bearer t.extraheader', 'fetch']),
    ).toEqual(['-c', '***', '***']);
    expect(redactArgv(['config', 'http.https://u:p@h.test/.extraHeader', 'v'])).toEqual([
      'config',
      'http.https://***@h.test/.extraHeader',
      '***',
    ]);
  });
});

describe('URL passwords that hold @, /, ? or ://', () => {
  it.each([
    ['https://me@corp.com:pa/ss@host/r.git', 'https://***@host/r.git'],
    ['https://user:p://x@host/r', 'https://***@host/r'],
    ['https://u:a/b?c@host/r', 'https://***@host/r'],
    ['https://u:pa#ss@host/r', 'https://***@host/r'],
    ['https://user:my pass@host/r.git', 'https://***@host/r.git'],
    ['https://abc/def==@example.com/repo.git', 'https://***@example.com/repo.git'],
    ['https:///user:pw@host/r.git', 'https://***@host/r.git'],
    ['https://host:8080/r', 'https://host:8080/r'],
    ['https://host/r@x', 'https://***@x'],
  ])('redacts %s', (word, expected) => {
    expect(redactArgvWord(word)).toBe(expected);
  });

  it('redacts only URL user information in a GitArgumentError message', () => {
    const message = 'clone: config value for "http.extraHeader" must not contain NUL, CR or LF';
    expect(new GitArgumentError(message).message).toBe(message);
    expect(new GitArgumentError('bad (got "https://u:p@h/r"); mail a@b').message).toBe(
      'bad (got "https://***@b',
    );
  });

  it('redacts a quoted URL password with white space or quotes in a GitArgumentError message', () => {
    expect(new GitArgumentError('bad (got "https://user:my pass@host/r.git")').message).toBe(
      'bad (got "https://***@host/r.git")',
    );
    expect(
      new GitArgumentError(`size 5" (got ${JSON.stringify('https://user:pa"ss@host/r.git')})`)
        .message,
    ).toBe('size 5" (got "https://***@host/r.git")');
    expect(new GitArgumentError("bad url 'https://user:pa ss@host/r'").message).toBe(
      "bad url 'https://***@host/r'",
    );
  });

  it('reads a message with an unclosed quote in linear time', () => {
    const message = `x:// "${'\\"'.repeat(200_000)}`;
    const start = performance.now();
    expect(new GitArgumentError(message).message).toBe(message);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('redacts a quoted extraHeader key followed by =', () => {
    expect(redactArgvWord("'http.https://h/.extraheader'='AUTH: x'")).toBe(
      "'http.https://h/.extraheader'=***",
    );
    expect(redactArgvWord('"http.extraheader"="AUTH: x"')).toBe('"http.extraheader"=***');
  });

  it('redacts the value pattern after a --get-regexp name pattern', () => {
    expect(redactArgv(['config', '--get-regexp', 'http\\..*\\.extraheader', 'Bearer tok'])).toEqual(
      ['config', '--get-regexp', 'http\\..*\\.extraheader', '***'],
    );
    for (const pattern of ['http.*extraheader', '^http\\..*extraheader$', 'extraheader']) {
      expect(redactArgv(['config', '--get-regexp', pattern, 'Bearer tok'])[3]).toBe('***');
    }
  });

  it('treats a key whose URL holds = as a key, and names outside git config as data', () => {
    // The query in the key's URL is hidden like any URL query.
    expect(redactArgv(['config', '--', 'http.https://h.test/p?a=b.extraheader', 'S'])).toEqual([
      'config',
      '--',
      'http.https://h.test/p?***',
      '***',
    ]);
    expect(redactArgv(['-C', '/srv/extraheader-demo', 'status', '-z'])).toEqual([
      '-C',
      '/srv/extraheader-demo',
      'status',
      '-z',
    ]);
  });

  it('hides credential words with an @, and keeps file URLs', () => {
    expect(redactArgvWord('credential.https://example.com.username=dev@example.com')).toBe(
      'credential.***',
    );
    expect(redactArgvWord('credential.https://u:p@h.test.helper=!/opt/node@22/bin/node x')).toBe(
      'credential.***',
    );
    expect(redactArgvWord('file:///home/u/pkg@1.0.git')).toBe('file:///home/u/pkg@1.0.git');
    expect(redactArgvWord('ext::https://u:p@h/r')).toBe('ext::https://***@h/r');
  });

  it('redacts the value pattern after any --get-regexp name pattern', () => {
    expect(redactArgv(['config', '--get-regexp', '^http\\.', 'Bearer tok'])).toEqual([
      'config',
      '--get-regexp',
      '^http\\.',
      '***',
    ]);
    expect(
      redactArgv(['config', '--default', 'S', '--get-regexp', 'extraheader=']).includes('S'),
    ).toBe(false);
  });

  it('hides every word after the name of a git config call', () => {
    expect(redactArgv(['config', 'get', '--regexp', '--value', 'Bearer tok', '^http\\.'])).toEqual([
      'config',
      'get',
      '--regexp',
      '--value',
      '***',
      '^http\\.',
    ]);
    expect(redactArgv(['config', '--get-regex', '^http\\.', 'Bearer tok'])[3]).toBe('***');
    expect(redactArgv(['config', '--file', 'f.cfg', 'user.name', 'A'])).toEqual([
      'config',
      '--file',
      'f.cfg',
      '***',
      '***',
    ]);
    expect(redactArgv(['git', '-C', '/r', 'config', '--b', 'http.extraHeader', 'A: t'])).toEqual([
      'git',
      '-C',
      '/r',
      'config',
      '--b',
      'http.extraHeader',
      '***',
    ]);
    expect(redactArgv(['git', 'add', 'config', 'a.ts', 'b.ts'])).toEqual([
      'git',
      'add',
      'config',
      'a.ts',
      'b.ts',
    ]);
    expect(redactArgv(['-C', 'config', 'status', 'a', 'b'])).toEqual([
      '-C',
      'config',
      'status',
      'a',
      'b',
    ]);
    expect(redactArgv(['-c', 'x.y=1', '--git-dir', '/g', 'config', 'k', 'v'])[6]).toBe('***');
    expect(redactArgv(['config', 'set', 'core.x', 'v'])).toEqual([
      'config',
      'set',
      'core.x',
      '***',
    ]);
    expect(redactArgv(['-c', 'a.b=1', 'status'])).toEqual(['-c', 'a.b=1', 'status']);
  });

  it('hides every word after submodule foreach', () => {
    expect(
      redactArgv(['git', '-C', '/r', 'submodule', 'foreach', 'git', 'config', '--default', 'S']),
    ).toEqual(['git', '-C', '/r', 'submodule', 'foreach', '***', '***', '***', '***']);
    expect(redactArgv(['git', 'submodule', 'status', 'a'])).toEqual([
      'git',
      'submodule',
      'status',
      'a',
    ]);
  });

  it('hides every word after bisect run and for-each-repo', () => {
    expect(redactArgv(['git', 'bisect', 'run', 'git', 'config', 'a.b', 'S'])).toEqual([
      'git',
      'bisect',
      'run',
      '***',
      '***',
      '***',
      '***',
    ]);
    expect(redactArgv(['for-each-repo', '--config=maintenance.repo', 'config', 'S'])).toEqual([
      'for-each-repo',
      '***',
      '***',
      '***',
    ]);
    expect(redactArgv(['git', 'bisect', 'start', 'v1'])).toEqual(['git', 'bisect', 'start', 'v1']);
  });

  it('redacts URL user information and header values in text', () => {
    expect(redactText("fatal: unable to access 'https://u:pw@h.test/r.git/': 403")).toBe(
      "fatal: unable to access 'https://***@h.test/r.git/': 403",
    );
    expect(
      redactText(
        "12:00:00.000000 git.c:460 trace: built-in: git -c 'http.extraHeader=A: B' fetch\nnext",
      ),
    ).toBe('12:00:00.000000 git.c:460 trace: built-in: git ***\nnext');
    expect(redactText('12:00:00.000000 git.c:460 trace: built-in: git config user.token S')).toBe(
      '12:00:00.000000 git.c:460 trace: built-in: git config ***',
    );
    expect(
      redactText("12:00:00.000000 run-command.c:1 trace: run_command: 'unclosed\nS2\nerror: x"),
    ).toBe('12:00:00.000000 run-command.c:1 trace: run_command: ***\n***\n***');
    expect(redactText('12:00:00.000000 git.c:460 trace: built-in: git status')).toBe(
      '12:00:00.000000 git.c:460 trace: built-in: git status',
    );
    expect(redactText('12:00:00.000000 common-main.c:58 start git config a.b S')).toBe(
      '12:00:00.000000 common-main.c:58 start git config ***',
    );
    expect(redactText('start /usr/bin/git config a.b S')).toBe('start /usr/bin/git config ***');
    expect(redactText("12:00:00.000000 run-command.c:654 trace: run_command: 'sh -c x S'")).toBe(
      '12:00:00.000000 run-command.c:654 trace: run_command: ***',
    );
    expect(redactText("12:00:00.000000 git.c:1 child_start[1] 'echo S >&2'")).toBe(
      '12:00:00.000000 git.c:1 child_start[1] ***',
    );
    expect(
      redactText('12:00:00.000000 trace.c:414 performance: 0.0001 s: git command: git config a S'),
    ).toBe('12:00:00.000000 trace.c:414 performance: 0.0001 s: git command: git config ***');
    // Trace lines that echo no command line keep their words.
    expect(redactText('12:00:00.000000 setup.c:1 setup: git_dir: /tmp/r/.git')).toBe(
      '12:00:00.000000 setup.c:1 setup: git_dir: /tmp/r/.git',
    );
    expect(
      redactText("12:00:00.000000 http.c:756 == Info: Couldn't find host\nfatal: unable to access"),
    ).toBe("12:00:00.000000 http.c:756 == Info: Couldn't find host\nfatal: unable to access");
    // The lines of a multi-line echo end where its quote closes.
    expect(
      redactText("12:00:00.000000 git.c:460 trace: built-in: git commit -m 'a\n\nb S'\nfatal: x"),
    ).toBe('12:00:00.000000 git.c:460 trace: built-in: ***\n***\n***\nfatal: x');
    expect(
      messageLines("12:00:00.000000 git.c:460 trace: built-in: git x 'a\nb'\nfatal: x"),
    ).toEqual(['fatal: x']);
    expect(
      redactText('Rebasing (1/2)\r12:00:00.000000 git.c:1 trace: built-in: git config a S'),
    ).toBe('Rebasing (1/2)\r12:00:00.000000 git.c:1 trace: built-in: git config ***');
    // An untimed line is an echo only for a Git program, and never continues.
    expect(redactText("start lint: don't commit\nerror: lint failed")).toBe(
      "start lint: don't commit\nerror: lint failed",
    );
    // After `git-<name>`, the second word is an argument.
    expect(redactText('12:00:00.000000 git.c:1 trace: exec: git-cfg S')).toBe(
      '12:00:00.000000 git.c:1 trace: exec: git-cfg ***',
    );
    // A trace-shaped line inside an open quote is part of the echo.
    expect(
      redactText(
        "12:00:00.000000 git.c:1 trace: built-in: git commit -m 'a\n12:00:00.000000 git.c:1 trace: x\nfatal: S'\nerror: real",
      ),
    ).toBe('12:00:00.000000 git.c:1 trace: built-in: ***\n***\n***\nerror: real');
    expect(redactText('=> Send header: X-Note: S1 extraheader S2')).toBe('=> Send header:***');
    expect(redactText('12:00:00.000000 git.c:1 trace: alias expansion: cfg => config a.b S')).toBe(
      '12:00:00.000000 git.c:1 trace: alias expansion: cfg => config ***',
    );
    // Other trace labels echo no command line: an apostrophe there opens nothing.
    expect(
      redactText("12:00:00.000000 git.c:1 trace: resolved executable dir: C:/D'Arcy/bin\nfatal: x"),
    ).toBe("12:00:00.000000 git.c:1 trace: resolved executable dir: C:/D'Arcy/bin\nfatal: x");
    expect(redactText('12:00:00.000000 run-command.c:1 exec[0] git config a.b S')).toBe(
      '12:00:00.000000 run-command.c:1 exec[0] git config ***',
    );
    expect(redactText('12:00:00.000000 http.c:845 == Info: [HTTP/2] [1] [x-api-key: S]')).toBe(
      '12:00:00.000000 http.c:845 == Info: [HTTP/2] [1] [x-api-key:***',
    );
    expect(redactText('12:00:00.000000 http.c:1 == Info: h2 [x-api-key: S]')).toBe(
      '12:00:00.000000 http.c:1 == Info: h2 [x-api-key:***',
    );
    expect(redactText('child_start[0] git-cf S\nalias cf -> config a.b S')).toBe(
      'child_start[0] git-cf ***\nalias cf -> config ***',
    );
    expect(redactText('12:00:00.000000 http.c:804 <= Recv header: set-cookie: s=S; Path=/')).toBe(
      '12:00:00.000000 http.c:804 <= Recv header: set-cookie:***',
    );
    expect(redactText('12:00:00.000000 http.c:845 == Info: Added cookie s="S" for domain h')).toBe(
      '12:00:00.000000 http.c:845 == Info: Added cookie ***',
    );
    expect(redactText("start 'C:\\Program Files\\Git\\bin\\git.exe' config a.b S")).toBe(
      'start ***',
    );
    expect(redactText("start 'C:/Git/bin/GIT.EXE' config a.b S")).toBe(
      'start C:/Git/bin/GIT.EXE config ***',
    );
    // A key name without a value is kept.
    expect(redactText('not data-only: http.https://h.test/.extraheader, core.sshcommand')).toBe(
      'not data-only: http.https://h.test/.extraheader, core.sshcommand',
    );
    expect(redactText('> Authorization: Basic abc')).toBe('> Authorization:***');
    expect(redactText('=> Send header: X-Api-Key: S')).toBe('=> Send header:***');
    expect(redactText('error: no URL here, a@b')).toBe('error: no URL here, a@b');
  });

  it('redacts the message, stderr and paths of a GitError', () => {
    const error = new GitError('NonZeroExit', 'failed for https://u:pw@h.test/r', {
      workdir: 'https://u:pw@h.test/w',
      gitDir: 'ssh://u:pw@h.test/g',
      stderr: 'fatal: https://u:pw@h.test/r',
      stdout: 'https://u:pw@h.test/kept',
    });
    expect(error.message).toBe('failed for https://***@h.test/r');
    expect(error.context).toMatchObject({
      workdir: 'https://***@h.test/w',
      gitDir: 'ssh://***@h.test/g',
      stderr: 'fatal: https://***@h.test/r',
      stdout: 'https://u:pw@h.test/kept',
    });
  });

  it('finds a git config call after --config-env, and hides words after -- or a pattern', () => {
    expect(
      redactArgv(['git', '--config-env', 'a.b=V', 'config', '--default', 'S', '--get', 'x']),
    ).toEqual(['git', '--config-env', 'a.b=V', 'config', '--default', '***', '--get', 'x']);
    expect(redactArgv(['git', '--shallow-file', 'f', 'config', 'k', 'S'])[5]).toBe('***');
    expect(redactArgv(['git', 'config', '--', '-bad.key', 'S'])).toEqual([
      'git',
      'config',
      '--',
      '-bad.key',
      '***',
    ]);
    expect(redactArgv(['git', 'config', '--get-regexp', 'get', 'Bearer tok'])[4]).toBe('***');
    expect(redactArgv(['git', 'config', 'get', 'k', 'x'])).toEqual([
      'git',
      'config',
      'get',
      'k',
      '***',
    ]);
  });

  it('hides a word where a header assignment and URL user information meet', () => {
    expect(redactArgvWord('https://u:secret-http.extraheader=x@h/r')).toBe('***');
    expect(
      redactArgvWord('credential.https://example.com/repo.helper=!curl https://u:p.helper=s@r/x'),
    ).toBe('credential.***');
  });

  it('hides everything after credential. when a URL in the word is followed by an @', () => {
    expect(redactArgvWord('credential.https://ghpT.helper=x@github.com.helper=store')).toBe(
      'credential.***',
    );
    expect(redactArgvWord('credential.https://u/x:S.helper=@h.helper=cmd')).toBe('credential.***');
  });

  it('hides credential words after -c too, and leaves other words to the URL rule', () => {
    expect(redactArgvWord('credential.https://u:p.helper=w@host.interactive=false')).toBe(
      'credential.***',
    );
    expect(redactArgvWord('credential.https://u:p.helper=w@host.helper')).toBe('credential.***');
    expect(redactArgvWord('credential.https://secret.helper=x@h.test.interactive=false')).toBe(
      'credential.***',
    );
    expect(redactArgvWord('credential.https://h.test.helper=store')).toBe(
      'credential.https://h.test.helper=store',
    );
    expect(redactArgvWord('credential.https://h.test/p.username=a@b')).toBe('credential.***');
    expect(redactArgvWord('credential.https://u:12345.helper=ss@h.interactive=false')).toBe(
      'credential.***',
    );
    expect(
      redactArgv([
        'submodule',
        'foreach',
        './extraheader-setup.sh && git config http.extraheader "A: S" && git -c http.extraheader=x fetch',
      ])[2],
    ).toBe('***');
    expect(redactArgvWord('credential.https://u:pa.helper=ss@h.helper=store')).toBe(
      'credential.***',
    );
    expect(redactArgvWord('https://bob:credential.helper=pw@h/r')).toBe('https://***@h/r');
    expect(redactArgvWord('-ccredential.https://h.test.username=a@b')).toBe('-ccredential.***');
  });

  it('redacts a refused config key quoted in an argument error', () => {
    expect(() => checkedConfigKey('config.setRaw', 'key', 'http.extraHeader=A: S')).toThrow(
      '(got "http.extraHeader=***")',
    );
    expect(() => cloneConfigArgs({ 'http.extraHeader=A: S': 'x' })).toThrow(
      'config key "http.extraHeader=***"',
    );
  });

  it('finds an extraHeader assignment after another key that ends like it', () => {
    expect(redactArgvWord('x.extraheader=a,http.extraheader=S')).toBe(
      'x.extraheader=a,http.extraheader=***',
    );
    expect(redactArgvWord('http.extraheader=S')).toBe('http.extraheader=***');
  });

  it('redacts the --d abbreviation of --default', () => {
    expect(redactArgv(['config', '--d', 'X', '--get', 'http.extraHeader'])).toEqual([
      'config',
      '--d',
      '***',
      '--get',
      'http.extraHeader',
    ]);
    expect(redactArgv(['config', '--d=X', '--get', 'http.extraHeader'])[1]).toBe('--d=***');
  });

  it('redacts an extraHeader value in a shell command word', () => {
    for (const word of [
      "git config --local 'http.https://h.test/.extraheader' 'AUTHORIZATION: x'",
      'git config --default "S" --get http.extraheader',
      'git config http.extraheader "AUTH: S1"; git -c http.extraheader= fetch',
      'git config core.extraheader=a; git config http.extraheader=S',
    ]) {
      expect(redactArgvWord(word)).toBe('***');
    }
  });

  it('stays linear for many URLs without user information', () => {
    const word = 'a://b:c '.repeat(200_000);
    const start = performance.now();
    expect(redactArgvWord(`${word}@`)).toBe(`a://***@`);
    expect(redactArgvWord(word)).toBe(word);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('redacts a --default value in a git config call that names an extraHeader key', () => {
    expect(
      redactArgv(['config', '--default', 'Authorization: Bearer t', '--get', 'http.extraHeader']),
    ).toEqual(['config', '--default', '***', '--get', 'http.extraHeader']);
    expect(redactArgv(['config', '--default=X: t', '--get', 'http.extraHeader'])).toEqual([
      'config',
      '--default=***',
      '--get',
      'http.extraHeader',
    ]);
  });

  it('redacts URL user information quoted in a GitArgumentError message', () => {
    expect(new GitArgumentError('bad (got "https://user:tok@host/r.git\\u0000")').message).toBe(
      'bad (got "https://***@host/r.git\\u0000")',
    );
  });
});

describe('URL queries, credential helper lines and inline helpers', () => {
  it('hides the query of a URL in argv, stderr and messages', () => {
    expect(redactArgvWord('https://h.test/r.git?access_token=tok')).toBe(
      'https://h.test/r.git?***',
    );
    expect(redactArgvWord('https://u:p@h.test/r.git?t=1')).toBe('https://***@h.test/r.git?***');
    expect(
      redactText(
        "error: failed to fetch 'https://s3.test/obj?X-Amz-Signature=abc&X-Amz-Expires=60': 403\n",
      ),
    ).toBe("error: failed to fetch 'https://s3.test/obj?***': 403\n");
    expect(redactMessageUrls('see https://h.test/x?k=v and more')).toBe(
      'see https://h.test/x?*** and more',
    );
    // A `?` outside a URL stays.
    expect(redactText('fatal: what? no\n')).toBe('fatal: what? no\n');
  });

  it('hides the helper output Git quotes as an invalid credential line', () => {
    expect(redactText('warning: invalid credential line: ghp_TOKEN\nfatal: x\n')).toBe(
      'warning: invalid credential line: ***\nfatal: x\n',
    );
    // A `url=` value from a helper without a scheme, or that does not parse.
    expect(
      redactText(
        'warning: url has no scheme: tok:sec@h\nfatal: credential url cannot be parsed: tok:sec@h\n',
      ),
    ).toBe('warning: url has no scheme: ***\nfatal: credential url cannot be parsed: ***\n');
  });

  it('tells whether a listing without -z holds a secret entry', () => {
    expect(listsSecretConfig('credential.foo bar.helper=!echo\npassword=tok\n')).toBe(true);
    expect(listsSecretConfig('credential.https://h/?a=b.helper=x\n')).toBe(true);
    expect(listsSecretConfig('local\tfile:.git/config\thttp.extraHeader=x\n')).toBe(true);
    expect(listsSecretConfig('sendemail.smtpPass=x\n')).toBe(true);
    expect(listsSecretConfig('credential.useHttpPath=true\nuser.name=Me\n')).toBe(false);
    expect(listsSecretConfig('core.bare=false\n')).toBe(false);
    const long = `${'credential.'.repeat(100_000)}x\n`;
    const started = Date.now();
    expect(listsSecretConfig(long)).toBe(false);
    expect(redactStdout(`${'credential.'.repeat(100_000)}helper x\n`)).toBe(
      `${'credential.'.repeat(100_000)}helper ***\n`,
    );
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('takes time in proportion to the length of a long line', () => {
    // Each `://` and each `credential.` of a long word is read once, not from every later start.
    const urls = `${'https://'.repeat(100_000)}?`;
    const keys = `${'credential.'.repeat(100_000)}x\n`;
    const started = Date.now();
    expect(redactText(urls)).toBe(urls);
    expect(redactStdout(urls)).toBe(urls);
    expect(redactStdout(keys)).toBe(keys);
    expect(redactStdout(keys.replace('\n', '\0'))).toBe(keys.replace('\n', '\0'));
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('hides the query of each URL in a word, and keeps an empty query', () => {
    expect(redactText('a=https://h/r?t=1&u=2,b=http://h/?x')).toBe('a=https://h/r?***');
    expect(redactText("'https://h/?t=1' 'ssh://h/r?' x")).toBe("'https://h/?***' 'ssh://h/r?' x");
    expect(redactText('1https://h/?q')).toBe('1https://h/?***');
    expect(redactText('://h/?q')).toBe('://h/?q');
    // A `://` without a scheme does not hide a URL after it in the same word.
    expect(redactText('://https://h.test/?token=secret')).toBe('://https://h.test/?***');
    const bare = `${'://'.repeat(100_000)}?`;
    const started = Date.now();
    expect(redactText(bare)).toBe(bare);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('hides secret config values in stdout, in every format git config prints', () => {
    // --list, --get-regexp, and -z (key, line feed, value, NUL).
    expect(redactStdout('core.bare=false\ncredential.helper=!echo password=tok\n')).toBe(
      'core.bare=false\ncredential.helper=***\n',
    );
    expect(redactStdout('sendemail.smtppass hunter2\nuser.name Me\n')).toBe(
      'sendemail.smtppass ***\nuser.name Me\n',
    );
    expect(
      redactStdout('user.name\nMe\0http.https://h.test/.extraheader\nAuthorization: x\0'),
    ).toBe('user.name\nMe\0http.https://h.test/.extraheader\n***\0');
    expect(redactStdout('local\0http.extraHeader\nAuthorization: x\0')).toBe(
      'local\0http.extraHeader\n***\0',
    );
    // CRLF line ends stay, and only the lines with a URL or a header change.
    expect(redactStdout('a\r\ncredential.helper=!x\r\nhttps://u:p@h/r\r\nb')).toBe(
      'a\r\ncredential.helper=***\r\nhttps://***@h/r\r\nb',
    );
    expect(redactStdout('x https://h/r?t=1')).toBe('x https://h/r?***');
    // A CR inside a value is part of it, not a line end that would leave the rest shown.
    expect(redactStdout('sendemail.smtppass=abc\rdef\nuser.name=Me\n')).toBe(
      'sendemail.smtppass=***\nuser.name=Me\n',
    );
    expect(redactStdout('http.extraheader\nA\rB\0user.name\nMe\0')).toBe(
      'http.extraheader\n***\0user.name\nMe\0',
    );
    // A header line without a URL or extraHeader is content on stdout (a quoted commit message).
    expect(redactStdout('> Authorization: Bearer x\nsee https://h/\n')).toBe(
      '> Authorization: Bearer x\nsee https://h/\n',
    );
    // --show-origin and --show-scope print the origin and scope before the key, each with a tab.
    expect(
      redactStdout(
        'file:/tmp/config\tcredential.helper=!echo password=tok\n' +
          'local\tfile:.git/config\tsendemail.smtppass hunter2\nfile:x\tuser.name=Me\n',
      ),
    ).toBe(
      'file:/tmp/config\tcredential.helper=***\n' +
        'local\tfile:.git/config\tsendemail.smtppass ***\nfile:x\tuser.name=Me\n',
    );
    // A subsection may hold spaces; with -z it may also hold `=`, and the key runs to the LF.
    expect(redactStdout('credential.foo bar.helper=!echo x\nuser.name=Me\n')).toBe(
      'credential.foo bar.helper=***\nuser.name=Me\n',
    );
    expect(redactStdout('credential.https://h/?a=b c.helper\n!echo\npassword=tok\0')).toBe(
      'credential.https://h/?*** c.helper\n***\0',
    );
    // A tab inside a value is not an origin or scope.
    expect(redactStdout('credential.helper=!echo\tpassword=tok\nuser.name=Me\n')).toBe(
      'credential.helper=***\nuser.name=Me\n',
    );
    expect(redactStdout('command line:\tcredential.helper=x\tpassword=tok\n')).toBe(
      'command line:\tcredential.helper=***\n',
    );
    // With -z a value may hold line feeds: it is hidden up to its NUL, and the entries after stay.
    expect(
      redactStdout(
        'file:.git/config\0credential.helper\n!f() {\necho password=tok\n}; f\0user.name\nMe\0',
      ),
    ).toBe('file:.git/config\0credential.helper\n***\0user.name\nMe\0');
    expect(redactStdout('sendemail.smtppass\nhunter2\0user.name\nMe\0')).toBe(
      'sendemail.smtppass\n***\0user.name\nMe\0',
    );
    // A value that only mentions such a key stays.
    expect(redactStdout('alias.x=config credential.helper\n')).toBe(
      'alias.x=config credential.helper\n',
    );
  });

  it('hides the script of an inline credential helper in argv', () => {
    expect(redactArgv(['-c', 'credential.helper=!f() { echo password=tok; }; f', 'fetch'])).toEqual(
      ['-c', 'credential.helper=!***', 'fetch'],
    );
    expect(redactArgvWord('credential.https://h.test.helper=!echo password=tok')).toBe(
      'credential.https://h.test.helper=!***',
    );
    // A helper that names a program is kept.
    expect(redactArgvWord('credential.helper=store --file=/tmp/c')).toBe(
      'credential.helper=store --file=/tmp/c',
    );
  });
});

describe('leaks found by a second check of the redaction', () => {
  it('hides an SMTP password given with -c', () => {
    expect(
      redactArgv(['-c', 'sendemail.smtppass=tok', '-c', 'sendemail.work.smtpPass=tok', 'version']),
    ).toEqual(['-c', 'sendemail.smtppass=***', '-c', 'sendemail.work.smtpPass=***', 'version']);
    expect(redactArgvWord('--config=sendemail.smtpPass=tok')).toBe(
      '--config=sendemail.smtpPass=***',
    );
    expect(redactArgvWord('sendemail.smtpServer=smtp.test')).toBe('sendemail.smtpServer=smtp.test');
    // The subsection holds no `=`, so a value with `.smtpPass=` in it is hidden from its start, and
    // URL user information in the key is hidden too.
    expect(redactArgvWord('sendemail.smtpPass=left.right.smtpPass=tail')).toBe(
      'sendemail.smtpPass=***',
    );
    expect(redactArgvWord('sendemail.https://u:pw@h.smtpPass=tok')).toBe(
      'sendemail.https://***@h.smtpPass=***',
    );
  });

  it('keeps only the program and command of a GIT_TRACE2_PERF row that echoes a command line', () => {
    const row = (event: string, value: string) =>
      `01:12:06.032151 common-init.c:78             | d0 | main                     | ${event} |     |  0.006039 |           |              | ${value}\n`;
    expect(
      redactText(row('start       ', "/usr/bin/git -c 'credential.helper='\\!'echo tok' version")),
    ).toBe(row('start       ', '/usr/bin/git ***'));
    expect(
      redactText(row('alias       ', "alias:zz argv:['git ls-remote https://u:tok@h/r']")),
    ).toBe(row('alias       ', 'alias:zz ***'));
    const brief =
      "d0 | main                     | start        |     |  0.007535 |           |              | git -c 'credential.helper='\\!'echo tok' version\n";
    expect(redactText(brief)).toBe(
      'd0 | main                     | start        |     |  0.007535 |           |              | git ***\n',
    );
    // Other rows are kept.
    const exit =
      '01:12:06.032332 git.c:789                    | d0 | main                     | exit         |     |  0.006225 |           |              | code:0\n';
    expect(redactText(exit)).toBe(exit);
  });

  it('cuts the argv of a GIT_TRACE2_EVENT line to the program and command', () => {
    const line = (argv: string[]) =>
      `${JSON.stringify({ event: 'start', sid: 's', thread: 'main', argv })}\n`;
    expect(
      redactText(line(['/usr/bin/git', '-c', 'credential.helper=!echo password=tok', 'version'])),
    ).toBe(line(['/usr/bin/git', '***']));
    expect(redactText(line(['git', 'fetch', 'https://u:tok@h/r']))).toBe(
      line(['git', 'fetch', '***']),
    );
    expect(redactText(line(['git', 'status']))).toBe(line(['git', 'status']));
    expect(redactText('{"event":"start","argv":["git","-c","x=tok"\n')).toBe('***\n');
    // Inside an echo whose quote has not closed, an event-like line is part of the echo.
    expect(
      redactText(
        "12:00:00.000000 git.c:460 trace: built-in: git -c 'credential.helper=!f() {\n" +
          '{"event":"start","argv":["tok"]}\n}\'\n',
      ),
    ).toBe('12:00:00.000000 git.c:460 trace: built-in: ***\n***\n***\n');
    const other = '{"event":"exit","sid":"s","code":0}\n';
    expect(redactText(other)).toBe(other);
  });

  it('hides a query up to the quote that closes a quoted URL', () => {
    expect(redactText("fatal: unable to access 'https://h.test/r?t=ab'tok/': URL rejected\n")).toBe(
      "fatal: unable to access 'https://h.test/r?***': URL rejected\n",
    );
    expect(redactArgvWord("https://h.test/r?access_token=ab'tok")).toBe('https://h.test/r?***');
    expect(redactText("'https://h/?t=1' 'ssh://h/r?' x")).toBe("'https://h/?***' 'ssh://h/r?' x");
  });
});

describe('libcurl verbose request headers (older Git under GIT_CURL_VERBOSE)', () => {
  it('hides the values of the bare header lines after a request line, and cookies it adds', () => {
    // As Git 2.25 prints them: only the request line is marked.
    const trace = [
      '* Connected to 127.0.0.1 (127.0.0.1) port 8801',
      '> GET /r/info/refs?service=git-upload-pack HTTP/1.1\r',
      'Host: 127.0.0.1:8801\r',
      'Cookie: sid=tok\r',
      'Authorization: Bearer tok\r',
      'Proxy-Authorization: Basic dG9r\r',
      '\r',
      '< HTTP/1.0 404 Not Found\r',
      '* Added cookie sid="tok" for domain 127.0.0.1, path /r/info/, expire 0',
      "fatal: repository 'http://127.0.0.1:8801/r/' not found",
      '',
    ].join('\n');
    expect(redactText(trace)).toBe(
      [
        '* Connected to 127.0.0.1 (127.0.0.1) port 8801',
        '> GET /r/info/refs?*** HTTP/1.1\r',
        'Host: ***\r',
        'Cookie: ***\r',
        'Authorization: ***\r',
        'Proxy-Authorization: ***\r',
        '\r',
        '< HTTP/1.0 404 Not Found\r',
        '* Added cookie ***',
        "fatal: repository 'http://127.0.0.1:8801/r/' not found",
        '',
      ].join('\n'),
    );
  });

  it('hides the query of a request target, a path or a whole URL through a proxy', () => {
    expect(redactText('> GET /r?token=tok/info/refs&service=x HTTP/1.1\r\n')).toBe(
      '> GET /r?*** HTTP/1.1\r\n',
    );
    expect(redactText('> GET http://h.test/r?token=tok/info/refs HTTP/1.0\r\n')).toBe(
      '> GET http://h.test/r?*** HTTP/1.0\r\n',
    );
  });

  it('hides the headers of an HTTP/2 info line that libcurl itself prints', () => {
    expect(redactText('* [HTTP/2] [1] [authorization: Bearer tok]\n')).toBe(
      '* [HTTP/2] [1] [authorization:***\n',
    );
    expect(redactText('* [HTTP/2] [1] [:path: /r?access_token=tok]\n')).toBe(
      '* [HTTP/2] [1] [:path:***\n',
    );
    expect(redactText('* h2h3 [cookie: sid=tok]\n')).toBe('* h2h3 [cookie:***\n');
    expect(redactText('* [HTTP/2] [1] OPENED stream for https://h.test/r\n')).toBe(
      '* [HTTP/2] [1] OPENED stream for https://h.test/r\n',
    );
  });

  it('hides the query of a relative redirect target', () => {
    expect(redactText('< Location: /r2/info/refs?service=x&access_token=tok\r\n')).toBe(
      '< Location: /r2/info/refs?***\r\n',
    );
    expect(redactText('< location: /r2?t=tok\n')).toBe('< location: /r2?***\n');
    expect(redactText('12:00:00.000000 http.c:703 <= Recv header: Location: /r2?t=tok\n')).toBe(
      '12:00:00.000000 http.c:703 <= Recv header: Location: /r2?***\n',
    );
    expect(redactText('< Location: /r2/info/refs\n')).toBe('< Location: /r2/info/refs\n');
  });

  it('hides the token of any challenge but Basic, Digest and Bearer, wherever it stands', () => {
    const recv = '12:00:00.000000 http.c:804 <= Recv header: ';
    expect(redactText(`${recv}WWW-Authenticate: Basic realm="x", Negotiate tok\n`)).toBe(
      `${recv}WWW-Authenticate: Basic realm="x", Negotiate ***\n`,
    );
    expect(redactText('< WWW-Authenticate: Basic realm="x", NTLM tok\r\n')).toBe(
      '< WWW-Authenticate: Basic realm="x", NTLM ***\r\n',
    );
    expect(redactText(`${recv}www-authenticate:\tnegotiate tok\n`)).toBe(
      `${recv}www-authenticate:\tnegotiate ***\n`,
    );
    expect(redactText(`${recv}WWW-Authenticate: Negotiate , NTLM tok\n`)).toBe(
      `${recv}WWW-Authenticate: Negotiate , NTLM ***\n`,
    );
    expect(redactText(`${recv}WWW-Authenticate:Negotiate tok\n`)).toBe(
      `${recv}WWW-Authenticate:Negotiate ***\n`,
    );
    expect(redactText(`${recv}WWW-Authenticate: Kerberos tok\n`)).toBe(
      `${recv}WWW-Authenticate: Kerberos ***\n`,
    );
    expect(redactText(`${recv}WWW-Authenticate: Mutual tok\n`)).toBe(
      `${recv}WWW-Authenticate: Mutual ***\n`,
    );
    expect(redactText(`${recv}WWW-Authenticate: SCRAM-SHA-256 realm="x", data=tok\n`)).toBe(
      `${recv}WWW-Authenticate: SCRAM-SHA-256 ***\n`,
    );
    // a quoted comma and scheme-like words inside a quoted string are skipped
    expect(redactText(`${recv}WWW-Authenticate: Basic realm="a, Negotiate b"\n`)).toBe(
      `${recv}WWW-Authenticate: Basic realm="a, Negotiate b"\n`,
    );
    for (const kept of [
      'WWW-Authenticate: Digest realm="x", nonce="n", opaque="o", algorithm=MD5',
      'WWW-Authenticate: Bearer realm="y", error="invalid_token", error_description="expired"',
      'WWW-Authenticate: Negotiate',
      'WWW-Authenticate: Negotiate, NTLM',
      'WWW-Authenticate: Basic realm="x", Negotiate , Digest realm="y", nonce="n"',
      'WWW-Authenticate: NTLM\t, Basic realm="x"',
      'Proxy-Authenticate: Basic realm="proxy"',
    ]) {
      expect(redactText(`${recv}${kept}\n`)).toBe(`${recv}${kept}\n`);
    }
  });

  it('hides the continuation of a folded header line', () => {
    expect(redactText('12:00:00.000000 http.c:804 <= Recv header:  Negotiate tok\n')).toBe(
      '12:00:00.000000 http.c:804 <= Recv header:  ***\n',
    );
    expect(redactText('<   NTLM tok\r\n')).toBe('<   ***\r\n');
    expect(redactText('<= Recv header: \n')).toBe('<= Recv header: \n');
  });

  it('hides an NTLM challenge, a cookie after two spaces, and headers after a padded request line', () => {
    expect(redactText('< WWW-Authenticate: NTLM tok\r\n')).toBe('< WWW-Authenticate: NTLM ***\r\n');
    expect(
      redactText('15:46:37.561032 http.c:804 <= Recv header: WWW-Authenticate: Negotiate tok\n'),
    ).toBe('15:46:37.561032 http.c:804 <= Recv header: WWW-Authenticate: Negotiate ***\n');
    expect(redactText('<= Recv header: Proxy-Authenticate: NTLM tok\n')).toBe(
      '<= Recv header: Proxy-Authenticate: NTLM ***\n',
    );
    expect(redactText('<= Recv header: WWW-Authenticate: Basic realm="x"\n')).toBe(
      '<= Recv header: WWW-Authenticate: Basic realm="x"\n',
    );
    expect(redactText('< WWW-Authenticate: Basic realm="x"\r\n')).toBe(
      '< WWW-Authenticate: Basic realm="x"\r\n',
    );
    expect(redactText('*  Added cookie a="tok"\n')).toBe('*  Added cookie ***\n');
    expect(redactText('> GET /r HTTP/1.1 \r\nAuthorization: Bearer tok\r\n\r\n')).toBe(
      '> GET /r HTTP/1.1 \r\nAuthorization: ***\r\n\r\n',
    );
  });

  it('hides a header name with other token characters, and a folded value', () => {
    expect(
      redactText('> GET /r HTTP/1.1\nX.Token: tok\nAuthorization: Bearer\n tok\n\nfatal: x\n'),
    ).toBe('> GET /r HTTP/1.1\nX.Token: ***\nAuthorization: ***\n***\n\nfatal: x\n');
  });

  it('leaves a header-like line alone outside a request', () => {
    expect(redactText('Note: see the docs\n')).toBe('Note: see the docs\n');
  });
});

describe('config values that can carry a secret besides helpers and headers', () => {
  it('hides core.sshCommand, core.gitProxy, imap.pass, imap.tunnel and proxies in a listing', () => {
    const listing = [
      'core.sshcommand=sshpass -p hunter2 ssh',
      'core.gitproxy=proxy-cmd --token tok1',
      'imap.pass=tok2',
      'imap.tunnel=ssh -q user:tok3@imap.example.com /usr/bin/imapd',
      'http.proxy=user:tok4@proxy.example.com:3128',
      'http.https://example.com/.proxy=user:tok5@proxy.example.com',
      'remote.origin.proxy=user:tok6@proxy.example.com',
      'http.proxyauthmethod=basic',
      'core.editor=vi',
      '',
    ].join('\n');
    const out = redactStdout(listing);
    expect(out).not.toMatch(/hunter2|tok\d/);
    expect(out).toContain('core.sshcommand=***');
    expect(out).toContain('remote.origin.proxy=***');
    expect(out).toContain('http.proxyauthmethod=basic');
    expect(out).toContain('core.editor=vi');
    const nul = 'global\0core.sshcommand\nsshpass -p hunter2 ssh\0local\0core.editor\nvi\0';
    expect(redactStdout(nul)).toBe('global\0core.sshcommand\n***\0local\0core.editor\nvi\0');
    expect(listsSecretConfig('core.sshcommand=sshpass -p x ssh\n')).toBe(true);
    expect(listsSecretConfig('local\thttp.proxy=u:p@h\n')).toBe(true);
    expect(listsSecretConfig('core.editor=vi\nhttp.proxyauthmethod=basic\n')).toBe(false);
    // A subsection can hold `=`: the words count wherever they stand.
    expect(listsSecretConfig('remote.foo=bar.proxy=user:tok@proxy\n')).toBe(true);
    expect(listsSecretConfig('url.a=b core.sshcommand=x\n')).toBe(true);
  });

  it('hides the same values in -c assignments', () => {
    expect(redactArgvWord('core.sshCommand=sshpass -p hunter2 ssh')).toBe('core.sshCommand=***');
    expect(redactArgvWord('-ccore.gitProxy=cmd tok')).toBe('-ccore.gitProxy=***');
    expect(redactArgvWord('--config=http.proxy=user:tok@proxy:3128')).toBe(
      '--config=http.proxy=***',
    );
    expect(redactArgvWord('remote.origin.proxy=user:tok@proxy')).toBe('remote.origin.proxy=***');
    expect(redactArgvWord('imap.pass=tok')).toBe('imap.pass=***');
    expect(redactArgvWord('http.proxyAuthMethod=basic')).toBe('http.proxyAuthMethod=basic');
  });
});

describe('bodies of HTTP answers that git-lfs traces', () => {
  const t = (n: number) => `20:00:50.8983${String(n).padStart(2, '0')}`;
  const secret = /tok-sig|tok-auth|tok-lock/;

  it('hides a piece that fits on its line and keeps the reason after it', () => {
    const stderr = [
      `${t(1)} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/objects/batch`,
      `${t(2)} trace git-lfs: HTTP: 200`,
      `${t(3)} trace git-lfs: HTTP: {"objects":[{"actions":{"upload":{"href":"http://127.0.0.1:1/s?X-Sig=tok-sig","header":{"Authorization":"RemoteAuth tok-auth"}}}}]}`,
      `${t(4)} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/locks`,
      `${t(5)} trace git-lfs: HTTP: 500`,
      `${t(6)} trace git-lfs: HTTP: {"message":"tok-lock"}`,
      'Locking a.bin failed: lock server exploded',
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out).toContain(`${t(3)} trace git-lfs: HTTP: ***\n`);
    expect(out).toContain(`${t(5)} trace git-lfs: HTTP: 500\n`);
    expect(out).toContain('\nLocking a.bin failed: lock server exploded\n');
    expect(out).toContain('HTTP: POST http://127.0.0.1:1/r/info/lfs/locks\n');
  });

  it('hides the lines a piece goes on in while its JSON is open', () => {
    const stderr = [
      `${t(2)} trace git-lfs: HTTP: 200`,
      `${t(3)} trace git-lfs: HTTP: {`,
      '  "objects": [{"href": "http://127.0.0.1:1/st',
      `${t(4)} trace git-lfs: HTTP: ore?X-Sig=tok-sig",`,
      '    "header": {"Authorization": "RemoteAuth tok-auth"}',
      '  }]',
      '}',
      'batch response: Fatal error: Server error',
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out.endsWith('***\n***\nbatch response: Fatal error: Server error\n')).toBe(true);
  });

  it('hides the copy of each piece that GIT_CURL_VERBOSE writes', () => {
    const stderr = [
      '< HTTP/1.1 500 Internal Server Error',
      '< Content-Type: application/vnd.git-lfs+json',
      '< ',
      `${t(6)} trace git-lfs: HTTP: {"message":"tok-lock"}`,
      '{"message":"tok-lock"}Locking a.bin failed: lock server exploded',
      '< HTTP/1.1 200 OK',
      '< ',
      `${t(7)} trace git-lfs: HTTP: {`,
      '  "href": "http://127.0.0.1:1/st',
      '{',
      `  "href": "http://127.0.0.1:1/st${t(8)} trace git-lfs: HTTP: ore?X-Sig=tok-sig",`,
      '  "header": {"Authorization": "RemoteAuth tok-auth"}',
      '}',
      'ore?X-Sig=tok-sig",',
      '  "header": {"Authorization": "RemoteAuth tok-auth"}',
      `}${t(9)} trace git-lfs: tq: starting transfer adapter "basic"`,
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out).toContain('\n***Locking a.bin failed: lock server exploded\n');
    expect(out).toContain(`***${t(8)} trace git-lfs: HTTP: ***\n`);
    expect(out).toContain(`***${t(9)} trace git-lfs: tq: starting transfer adapter "basic"\n`);
    expect(out.split('\n')).toHaveLength(stderr.split('\n').length);
  });

  it('hides a text body, with lines like trace lines in it, up to a line git-lfs writes', () => {
    const stderr = [
      `${t(2)} trace git-lfs: HTTP: 401`,
      `${t(3)} trace git-lfs: HTTP: denied for tok-auth`,
      'see tok-sig',
      `${t(4)} trace git-lfs: fake`,
      'and tok-lock',
      `${t(5)} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/locks`,
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out).toContain(
      `\n${t(5)} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/locks\n`,
    );

    const reported = redactText(
      [
        `${t(2)} trace git-lfs: HTTP: 401`,
        `${t(3)} trace git-lfs: HTTP: denied for tok-auth`,
        `${t(4)} trace git-lfs: api error: Authentication required`,
        'Locking a.bin failed: Authentication required',
        '',
      ].join('\n'),
    );
    expect(reported).not.toMatch(secret);
    expect(reported).toContain('\nLocking a.bin failed: Authentication required\n');
  });

  it('keeps the lines after git-lfs reports a failure it traced', () => {
    const traced = [
      `${t(2)} trace git-lfs: api error: denied`,
      'Locking a.bin failed: denied',
      'detail',
      'detail',
      '',
    ].join('\n');
    expect(messageLines(traced)).toEqual(['Locking a.bin failed: denied', 'detail', 'detail']);
  });

  it('compares the lines after a traced error in time that grows with their number', () => {
    const lines = Array.from({ length: 20000 }, (_, index) => `line ${index}`);
    const same = Array.from({ length: 20000 }, () => 'same');
    const alternating = Array.from({ length: 20000 }, (_, index) =>
      index % 2 === 0 ? 'same' : `line ${index}`,
    );
    for (const rest of [lines, same, alternating]) {
      const started = performance.now();
      const result = messageLines([`${t(2)} trace git-lfs: api error: x`, ...rest, ''].join('\n'));
      // A line that follows again later is left out, but the last of its kind.
      expect(result).toHaveLength(rest === same ? 1 : rest === lines ? 20000 : 10001);
      expect(performance.now() - started).toBeLessThan(5000);
    }
  });

  it('hides a body whatever the times of the trace lines and what comes before them', () => {
    const answer = (status: string, piece: string) => [
      `${status} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/objects/batch`,
      `${status} trace git-lfs: HTTP: 200`,
      `${piece} trace git-lfs: HTTP: {"objects":[{"header":{"Authorization":"tok-auth"}}]}`,
    ];
    // After a line of Git, with no trace line of Git itself (GIT_TRANSFER_TRACE with clone).
    const cloned = ["Cloning into 'x'...", ...answer(t(2), t(3)), ''].join('\n');
    expect(redactText(cloned)).not.toMatch(secret);
    expect(messageLines(cloned)).toEqual(["Cloning into 'x'..."]);
    // A time that goes back between processes.
    const back = answer('20:00:53.000000', '20:00:50.000000');
    expect(redactText([...back, ''].join('\n'))).not.toMatch(secret);
  });

  it('leaves out the verbose lines of parallel transfers whose trace lines come between', () => {
    const stderr = [
      `${t(2)} trace git-lfs: HTTP: GET http://127.0.0.1:1/bucket/a`,
      `${t(2)} trace git-lfs: xfer: adapter "basic" worker 1 starting`,
      `${t(2)} trace git-lfs: HTTP: GET http://127.0.0.1:1/bucket/b`,
      `${t(2)} trace git-lfs: xfer: adapter "basic" worker 1 waiting for Auth`,
      '> GET /bucket/a HTTP/1.1',
      '> Host: 127.0.0.1:1',
      '> ',
      `${t(3)} trace git-lfs: HTTP: 500`,
      '< HTTP/1.1 500 Internal Server Error',
      '< ',
      `${t(3)} trace git-lfs: xfer: adapter "basic" worker 0 finished job`,
      '> GET /bucket/b HTTP/1.1',
      '> ',
      `${t(3)} trace git-lfs: HTTP: 500`,
      '< HTTP/1.1 500 Internal Server Error',
      '< ',
      'Fatal error: Server error: http://127.0.0.1:1/bucket/a',
      '> GET /fake HTTP/1.1',
      '',
    ].join('\n');
    // A line like a request after git-lfs's own message has no trace to follow: it is a message.
    expect(messageLines(stderr)).toEqual([
      'Fatal error: Server error: http://127.0.0.1:1/bucket/a',
      '> GET /fake HTTP/1.1',
    ]);
  });

  it('hides a JSON body, with lines like trace lines in it, until its brackets close', () => {
    const stderr = [
      `${t(2)} trace git-lfs: HTTP: 200`,
      `${t(3)} trace git-lfs: HTTP: {`,
      '  "objects": [',
      `${t(4)} trace git-lfs: fake`,
      `${t(5)} trace git-lfs: HTTP: 200`,
      '    {"header": {"Authorization": "tok-auth"}}',
      '  ]',
      '}',
      `${t(6)} trace git-lfs: tq: starting transfer adapter "basic"`,
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out).toContain(`\n${t(6)} trace git-lfs: tq: starting transfer adapter "basic"\n`);
  });

  it('ends a body that is not JSON at a line git-lfs writes of its own', () => {
    const stderr = [
      `${t(2)} trace git-lfs: HTTP: 200`,
      `${t(3)} trace git-lfs: HTTP: not json tok-auth`,
      'more tok-sig',
      'batch response: Unable to parse HTTP response for POST http://127.0.0.1:1/objects/batch',
      'Uploading LFS objects:   0% (0/1), 0 B | 0 B/s',
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out).toContain('\nbatch response: Unable to parse HTTP response for POST');
    expect(out).toContain('\nUploading LFS objects:   0% (0/1)');
  });

  it('keeps hiding a body line that only starts with a time', () => {
    const stderr = [
      `${t(2)} trace git-lfs: HTTP: 401`,
      `${t(3)} trace git-lfs: HTTP: denied`,
      '12:00:00.123456 tok-auth',
      'more tok-sig',
      'Locking a.bin failed: Authentication required',
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out).toContain('\nLocking a.bin failed: Authentication required\n');
  });

  it('hides a piece that holds text like a trace line', () => {
    const piece = '{"objects":[{"actions":{"upload":{"header":{"Authorization":"tok-auth","X":"';
    const fake = '12:00:00.000000 trace git-lfs: x"},"href":"https://h/?sig=tok-sig"}}}]}';
    const stderr = [
      `${t(2)} trace git-lfs: HTTP: 200`,
      `${t(3)} trace git-lfs: HTTP: ${piece}${fake}`,
      `${t(4)} trace git-lfs: tq: starting transfer adapter "basic"`,
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out).toContain(`${t(4)} trace git-lfs: tq: starting transfer adapter "basic"\n`);

    const verbose = [
      '< HTTP/1.1 200 OK',
      '< ',
      `${t(3)} trace git-lfs: HTTP: ${piece}${fake}`,
      `${piece}${fake}${t(4)} trace git-lfs: tq: starting transfer adapter "basic"`,
      '',
    ].join('\n');
    const copied = redactText(verbose);
    expect(copied).not.toMatch(secret);
    expect(copied).toContain(`***${t(4)} trace git-lfs: tq: starting transfer adapter "basic"\n`);
  });

  it('hides a copied body that repeats its first line inside', () => {
    const body = [
      '[',
      '{"Authorization":"tok-auth"},',
      '[',
      '{"Authorization":"tok-auth"},',
      '{"Authorization":"tok-sig"}',
      ']',
      ']',
    ];
    const stderr = [
      '< HTTP/1.1 200 OK',
      '< ',
      `${t(3)} trace git-lfs: HTTP: ${body[0]}`,
      ...body.slice(1),
      ...body.slice(0, -1),
      `${body.at(-1)}${t(4)} trace git-lfs: tq: starting transfer adapter "basic"`,
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out).toContain(`***${t(4)} trace git-lfs: tq: starting transfer adapter "basic"\n`);
  });

  it('hides a copied body whose next line starts like its first', () => {
    const stderr = [
      '< HTTP/1.1 200 OK',
      '< ',
      `${t(3)} trace git-lfs: HTTP: [`,
      '[{"Authorization":"tok-auth"}]',
      ']',
      '[',
      '[{"Authorization":"tok-auth"}]',
      `]${t(4)} trace git-lfs: tq: starting transfer adapter "basic"`,
      '',
    ].join('\n');
    const out = redactText(stderr);
    expect(out).not.toMatch(secret);
    expect(out).toContain(`***${t(4)} trace git-lfs: tq: starting transfer adapter "basic"\n`);
  });

  it('reads a body of many lines in time proportional to its length', () => {
    const lines = Array.from({ length: 20000 }, (_, n) => `    "k${n}": "v",`);
    const stderr = [
      `${t(2)} trace git-lfs: HTTP: 200`,
      `${t(3)} trace git-lfs: HTTP: {`,
      ...lines,
      '    "header": {"Authorization": "RemoteAuth tok-auth"}',
      '}',
      'batch response: Fatal error',
      '',
    ].join('\n');
    const started = performance.now();
    const out = redactText(stderr);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(out).not.toMatch(secret);
    expect(out.endsWith('***\nbatch response: Fatal error\n')).toBe(true);
  });
});

describe('errors of sh about a command Git ran through it', () => {
  it('hides the command line that dash prints as $0', () => {
    expect(redactText('sshpass -p tok ssh: 1: sshpass: not found\nfatal: Could not read\n')).toBe(
      '***: 1: sshpass: not found\nfatal: Could not read\n',
    );
    expect(redactText('fatal: unable to access x: 1: y\n')).toBe(
      'fatal: unable to access x: 1: y\n',
    );
    expect(redactText('ssh: connect to host h port 22: Connection refused\n')).toBe(
      'ssh: connect to host h port 22: Connection refused\n',
    );
  });
});
