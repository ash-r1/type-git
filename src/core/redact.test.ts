/**
 * Credentials in the argv that errors and audit events report are replaced by `***`.
 */

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { NodeFsAdapter } from '../adapters/node/fs.js';
import type { ExecAdapter, SpawnOptions } from './adapters.js';
import { redactArgv, redactArgvWord } from './redact.js';
import type { AuditEvent } from './types.js';
import { GitError } from './types.js';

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
