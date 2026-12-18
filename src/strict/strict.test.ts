/**
 * command(): grammar-checked commands on contexts and repositories
 */

import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createContext, createNodeAdapters } from '../adapters/node/index.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { command } from './index.js';

describe('command()', () => {
  let root: string;
  const env = {
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
  };

  beforeEach(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), 'type-git-strict-')));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('runs command() on contexts, worktree repositories, and bare repositories', async () => {
    const ctx = createContext({ inheritEnv: true, env });
    const repo = await tg.init(ctx, join(root, 'repo'));
    const bare = await tg.init(ctx, join(root, 'bare.git'), { bare: true });
    const plain = { runtime: createNodeAdapters(), inheritEnv: true, env };

    expect((await command(ctx, 'version', [])).stdout).toMatch(/^git version /);
    expect((await command(plain, 'version', [])).stdout).toMatch(/^git version /);

    await writeFile(join(repo.workdir, 'file.txt'), 'content\n');
    const stored = await command(repo, 'hash-object', [['-w'], { operand: 'file.txt' }]);
    expect(stored.exitCode).toBe(0);
    const oid = stored.stdout.trim();
    expect((await command(repo, 'cat-file', [['-t'], { operand: oid }])).stdout.trim()).toBe(
      'blob',
    );

    const bareStored = await command(bare, 'hash-object', [['-w'], ['--stdin']], {
      stdin: 'x\n',
    });
    expect(bareStored.exitCode).toBe(0);
    expect(bareStored.stdout.trim()).toMatch(/^[0-9a-f]{40,64}$/);
  });

  it('names both accepted targets when given neither', async () => {
    const fake = { kind: 'worktree', workdir: '/srv/repo' };
    await expect(command(fake as never, 'status', [])).rejects.toThrow(
      new GitArgumentError(
        'Expected a GitContext (an object with a runtime, see createContext()) or a repository ' +
          'handle created by type-git (openRepo, openBareRepo, openAnyRepo, clone, init or ' +
          'worktreeAdd)',
      ),
    );
  });

  it('leaves repository handles as plain frozen values', async () => {
    const ctx = createContext({ inheritEnv: true, env });
    const repo = await tg.init(ctx, join(root, 'repo'));
    expect(Object.isFrozen(repo)).toBe(true);
    expect({ ...repo }).toEqual({ kind: 'worktree', workdir: repo.workdir });
    await writeFile(join(repo.workdir, 'a.txt'), 'a\n');
    await command(repo, 'add', [{ operand: 'a.txt' }] as never);
    expect((await tg.status(repo)).entries.map((entry) => entry.path)).toEqual(['a.txt']);
  });

  it('keeps the grammar checks of command()', async () => {
    const repo = await tg.init(createContext({ inheritEnv: true, env }), join(root, 'repo'));
    await expect(command(repo, 'log', [['--no-such-option']] as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(
      command(repo, 'hash-object', [{ operand: '--stdin' }] as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('throws the typed GitError on a non-zero exit with throwOnNonZero', async () => {
    const repo = await tg.init(createContext({ inheritEnv: true, env }), join(root, 'repo'));
    const missing = '0123456789abcdef0123456789abcdef01234567';
    const args = [['-t'], { operand: missing }] as const;

    const returned = await command(repo, 'cat-file', args);
    expect(returned.exitCode).not.toBe(0);
    expect((await command(repo, 'cat-file', args, { throwOnNonZero: false })).exitCode).toBe(
      returned.exitCode,
    );

    const error = await command(repo, 'cat-file', args, { throwOnNonZero: true }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    expect(error).toMatchObject({
      kind: 'NonZeroExit',
      context: {
        argv: expect.arrayContaining(['-C', repo.workdir, 'cat-file', '-t', missing]),
        exitCode: returned.exitCode,
        stderr: returned.stderr,
        workdir: repo.workdir,
      },
    });
    // Same error as raw() for the same argv.
    const raw = await tg
      .raw(repo, ['cat-file', '-t', missing], { throwOnNonZero: true })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      message: (raw as GitError).message,
      category: (raw as GitError).category,
      context: (raw as GitError).context,
    });

    // Success is returned unchanged.
    const version = await command(repo, 'rev-parse', [['--is-inside-work-tree']], {
      throwOnNonZero: true,
    });
    expect(version.stdout.trim()).toBe('true');
  });

  it('decodes bytes output into the error and throws Aborted with throwOnNonZero', async () => {
    const repo = await tg.init(createContext({ inheritEnv: true, env }), join(root, 'repo'));

    // Without a commit, `rev-parse HEAD` echoes `HEAD` to stdout and exits 128.
    await expect(
      command(repo, 'rev-parse', [{ operand: 'HEAD' }], { stdout: 'bytes', throwOnNonZero: true }),
    ).rejects.toMatchObject({ kind: 'NonZeroExit', context: { exitCode: 128, stdout: 'HEAD\n' } });

    const controller = new AbortController();
    controller.abort();
    await expect(
      command(repo, 'rev-parse', [{ operand: 'HEAD' }], {
        signal: controller.signal,
        throwOnNonZero: true,
      }),
    ).rejects.toMatchObject({ kind: 'Aborted' });
    const aborted = await command(repo, 'rev-parse', [{ operand: 'HEAD' }], {
      signal: controller.signal,
    });
    expect(aborted.aborted).toBe(true);
  });

  it('rejects a non-boolean throwOnNonZero', async () => {
    const repo = await tg.init(createContext({ inheritEnv: true, env }), join(root, 'repo'));
    await expect(
      command(repo, 'rev-parse', [{ operand: 'HEAD' }], { throwOnNonZero: 'yes' } as never),
    ).rejects.toThrow(new GitArgumentError('throwOnNonZero must be a boolean, got string'));
  });

  it('rejects objects not created by type-git', async () => {
    await expect(command({} as never, 'version', [])).rejects.toThrow(GitArgumentError);
    await expect(command(null as never, 'version', [])).rejects.toThrow(GitArgumentError);
  });
});
