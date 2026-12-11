/** `raw()` returns a failed result by default and throws it with `throwOnNonZero: true`. */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createContext, createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { BareRepo, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';

const CIRCULAR: Record<string, unknown> = {};
CIRCULAR.self = CIRCULAR;

describe('raw() throwOnNonZero', () => {
  let git: GitContext;
  let tempDir: string;
  let repo: WorktreeRepo;
  let bare: BareRepo;

  beforeAll(async () => {
    git = { runtime: createNodeAdapters() };
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-raw-throw-'));
    repo = (await tg.init(git, join(tempDir, 'work'))) as WorktreeRepo;
    bare = (await tg.init(git, join(tempDir, 'bare.git'), { bare: true })) as BareRepo;
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('returns a non-zero result unless asked to throw', async () => {
    for (const opts of [undefined, {}, { throwOnNonZero: false }]) {
      const result = await tg.raw(repo, ['rev-parse', '--verify', 'missing'], opts);
      expect(result.exitCode).toBe(128);
    }
  });

  it('throws the typed-operation GitError from WorktreeRepo.raw', async () => {
    const error = await tg
      .raw(repo, ['rev-parse', '--verify', 'missing'], { throwOnNonZero: true })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GitError);
    expect(error).toMatchObject({
      kind: 'NonZeroExit',
      message: 'Needed a single revision',
      context: {
        argv: ['git', '-C', repo.workdir, 'rev-parse', '--verify', 'missing'],
        workdir: repo.workdir,
        exitCode: 128,
        stdout: '',
        stderr: 'fatal: Needed a single revision\n',
      },
    });
  });

  it('throws from BareRepo.raw and Git.raw with their own context', async () => {
    await expect(
      tg.raw(bare, ['cat-file', '-e', 'HEAD'], { throwOnNonZero: true }),
    ).rejects.toMatchObject({
      kind: 'NonZeroExit',
      context: { gitDir: bare.gitDir, exitCode: 128 },
    });

    const error = await tg
      .raw(git, ['config', '--file', join(tempDir, 'none'), '--get', 'x.y'], {
        throwOnNonZero: true,
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).context).toMatchObject({ exitCode: 1, stderr: '' });
    expect((error as GitError).context).not.toHaveProperty('workdir');
    expect((error as GitError).context).not.toHaveProperty('gitDir');
  });

  it('returns a successful result unchanged', async () => {
    const result = await tg.raw(repo, ['rev-parse', '--is-inside-work-tree'], {
      throwOnNonZero: true,
    });
    expect(result).toMatchObject({ exitCode: 0, stdout: 'true\n' });
  });

  it('throws Aborted for a cancelled call', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      tg.raw(repo, ['status'], { throwOnNonZero: true, signal: controller.signal }),
    ).rejects.toMatchObject({ kind: 'Aborted' });
    const returned = await tg.raw(repo, ['status'], { signal: controller.signal });
    expect(returned.aborted).toBe(true);
  });

  it('throws from raw() on a type-git/node context', async () => {
    await expect(
      tg.raw(createContext(), ['config', '--file', join(tempDir, 'none'), '--get', 'x.y'], {
        throwOnNonZero: true,
      }),
    ).rejects.toMatchObject({ kind: 'NonZeroExit', context: { exitCode: 1 } });
  });

  it('keeps stdin and env when asked to throw', async () => {
    const result = await tg.raw(repo, ['var', 'GIT_AUTHOR_IDENT'], {
      throwOnNonZero: true,
      env: { GIT_AUTHOR_NAME: 'Raw Throw', GIT_AUTHOR_EMAIL: 'raw@example.com' },
    });
    expect(result.stdout).toContain('Raw Throw <raw@example.com>');
    const hashed = await tg.raw(repo, ['hash-object', '--stdin'], {
      throwOnNonZero: true,
      stdin: 'hello\n',
    });
    expect(hashed.stdout.trim()).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
  });

  it('reads options supplied through getters', async () => {
    class Input {
      public get stdin(): string {
        return 'hello\n';
      }
    }
    for (const throwOnNonZero of [false, true]) {
      const opts = Object.assign(new Input(), { throwOnNonZero });
      const hashed = await tg.raw(repo, ['hash-object', '--stdin'], opts);
      expect(hashed.stdout.trim()).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
    }
  });

  it('rejects a non-boolean throwOnNonZero before running Git', async () => {
    for (const value of ['true', 1, null, 1n, CIRCULAR]) {
      const opts = { throwOnNonZero: value } as unknown as { throwOnNonZero: boolean };
      await expect(tg.raw(repo, ['status'], opts)).rejects.toBeInstanceOf(GitArgumentError);
      await expect(tg.raw(bare, ['status'], opts)).rejects.toBeInstanceOf(GitArgumentError);
      await expect(tg.raw(git, ['version'], opts)).rejects.toBeInstanceOf(GitArgumentError);
    }
  });
});
