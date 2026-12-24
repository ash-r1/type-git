/**
 * Credentials in the argv that errors and audit events report are replaced by `***`.
 */

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { NodeFsAdapter } from '../adapters/node/fs.js';
import type { ExecAdapter, SpawnOptions } from './adapters.js';
import { redactArgv, redactArgvWord, redactText } from './redact.js';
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

  it('keeps positions when case folding changes the length, and leaves host:port URLs', () => {
    expect(redactArgvWord('http.https://İİİ.example/.extraHeader=SECRET')).toBe(
      'http.https://İİİ.example/.extraHeader=***',
    );
    for (const word of [
      'https://gerrit.example.com:8443/a/user@example.com/repo.git',
      'https://[::1]:8080/r@x',
      '--grep=http://localhost:3000/a@b',
    ]) {
      expect(redactArgvWord(word)).toBe(word);
    }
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
      'https://example.com/a@b',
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
    ).toEqual(['-c', 'http.extraHeader=***', '***']);
    expect(redactArgv(['config', 'http.https://u:p@h.test/.extraHeader', 'v'])).toEqual([
      'config',
      'http.https://***@h.test/.extraHeader',
      '***',
    ]);
  });
});

describe('redactText', () => {
  it('replaces URL user information in quoted and unquoted URLs of a message', () => {
    expect(
      redactText(
        "fatal: unable to access 'https://user:token@example.com/repo.git/': The requested URL " +
          'returned error: 403',
      ),
    ).toBe(
      "fatal: unable to access 'https://***@example.com/repo.git/': The requested URL returned " +
        'error: 403',
    );
    expect(redactText('remote: see https://a:b@x.test/p and ssh://git@y.test/q\n')).toBe(
      'remote: see https://***@x.test/p and ssh://***@y.test/q\n',
    );
  });

  it('ends a URL at white space or a quote, so text after it is kept', () => {
    expect(redactText("'https://example.com/r' failed for me@example.com/x")).toBe(
      "'https://example.com/r' failed for me@example.com/x",
    );
  });

  it('replaces an http.extraHeader value in a trace line up to the closing quote', () => {
    expect(
      redactText(
        "12:00:00.000000 git.c:463 trace: built-in: git -c 'http.extraHeader=Authorization: " +
          "Bearer abc' fetch origin",
      ),
    ).toBe("12:00:00.000000 git.c:463 trace: built-in: git -c 'http.extraHeader=***' fetch origin");
    // Without quotes, the value (which may contain spaces) runs to the end of the line.
    expect(redactText('git -c http.https://h/.extraheader=Authorization: Bearer abc\nnext')).toBe(
      'git -c http.https://h/.extraheader=***\nnext',
    );
  });

  it('takes time linear in the length of a long line', () => {
    const line = `remote: ${'x'.repeat(200_000)} ${'y'.repeat(200_000)}extraheader=://`;
    const start = performance.now();
    expect(redactText(`${line} https://u:p@h/r`)).toBe(`${line} https://***@h/r`);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('returns text without a URL or header unchanged', () => {
    const text = 'error: cannot lock ref refs/heads/main';
    expect(redactText(text)).toBe(text);
  });
});

describe('GitError redaction of messages', () => {
  it('redacts the message and stderr, and keeps stdout', () => {
    const error = new GitError('NonZeroExit', "unable to access 'https://u:p@h.test/r/'", {
      stdout: 'https://u:p@h.test/r',
      stderr: "fatal: unable to access 'https://u:p@h.test/r/'\n",
      firstProbe: { argv: ['fetch'], exitCode: 128, stderr: 'https://u:p@h.test/r' },
    });
    expect(error.message).toBe("unable to access 'https://***@h.test/r/'");
    expect(error.context.stderr).toBe("fatal: unable to access 'https://***@h.test/r/'\n");
    expect(error.context.firstProbe?.stderr).toBe('https://***@h.test/r');
    expect(error.context.stdout).toBe('https://u:p@h.test/r');
  });
});

describe('URL passwords that hold @, /, ? or ://', () => {
  it.each([
    ['https://me@corp.com:pa/ss@host/r.git', 'https://***@host/r.git'],
    ['https://user:p://x@host/r', 'https://***@host/r'],
    ['https://u:a/b?c@host/r', 'https://***@host/r'],
    ['https://u:pa#ss@host/r', 'https://***@host/r'],
    ['https://host:8080/r?mail=a@b.test', 'https://host:8080/r?mail=a@b.test'],
    ['https://host/r@x', 'https://host/r@x'],
  ])('redacts %s', (word, expected) => {
    expect(redactArgvWord(word)).toBe(expected);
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
