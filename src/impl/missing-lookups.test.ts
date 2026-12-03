/**
 * Lookups whose "not found" answer is a value, not an error:
 * `symbolicRef()` on a non-symbolic ref and `remote.getUrl()` with `allowMissing`.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { Git } from '../core/git.js';
import type { BareRepo, WorktreeRepo } from '../core/repo.js';
import { GitError } from '../core/types.js';
import { createGit } from './git-impl.js';

describe('lookups that may find nothing', () => {
  let tempDir: string;
  let git: Git;

  beforeAll(async () => {
    git = await createGit({ adapters: createNodeAdapters() });
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-missing-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function initRepoWithCommit(): Promise<WorktreeRepo> {
    const repo = (await git.init(join(tempDir, 'repo'))) as WorktreeRepo;
    await repo.raw(['config', 'user.email', 'test@example.com']);
    await repo.raw(['config', 'user.name', 'Test User']);
    await repo.raw(['commit', '--allow-empty', '-m', 'initial'], { throwOnNonZero: true });
    return repo;
  }

  describe('symbolicRef', () => {
    it('reads the target of a symbolic ref', async () => {
      const repo = await initRepoWithCommit();
      const branch = (await repo.raw(['symbolic-ref', 'HEAD'])).stdout.trim();

      await expect(repo.symbolicRef('HEAD')).resolves.toBe(branch);
    });

    it('returns undefined for a detached HEAD instead of throwing', async () => {
      const repo = await initRepoWithCommit();
      await repo.raw(['checkout', '--detach'], { throwOnNonZero: true });

      await expect(repo.symbolicRef('HEAD')).resolves.toBeUndefined();
    });

    it('returns undefined for a ref that is not symbolic or does not exist', async () => {
      const repo = await initRepoWithCommit();
      await repo.raw(['update-ref', 'refs/heads/plain', 'HEAD'], { throwOnNonZero: true });

      await expect(repo.symbolicRef('refs/heads/plain')).resolves.toBeUndefined();
      await expect(repo.symbolicRef('refs/heads/missing')).resolves.toBeUndefined();
    });

    it('still throws for an invalid ref name (exit 128)', async () => {
      const repo = await initRepoWithCommit();

      const error = await repo.symbolicRef('bad name').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).context.exitCode).toBe(128);
    });

    it('sets a symbolic ref and resolves to undefined', async () => {
      const repo = await initRepoWithCommit();
      await repo.raw(['branch', 'other'], { throwOnNonZero: true });

      await expect(repo.symbolicRef('HEAD', 'refs/heads/other')).resolves.toBeUndefined();
      await expect(repo.symbolicRef('HEAD')).resolves.toBe('refs/heads/other');
    });

    it('still throws when the operation is aborted', async () => {
      const repo = await initRepoWithCommit();
      const controller = new AbortController();
      controller.abort();

      await expect(
        repo.symbolicRef('HEAD', undefined, { signal: controller.signal }),
      ).rejects.toThrow(GitError);
    });

    it('types the read and write forms separately', () => {
      const repo = {} as WorktreeRepo;
      expectTypeOf(() => repo.symbolicRef('HEAD')).returns.toEqualTypeOf<
        Promise<string | undefined>
      >();
      expectTypeOf(() => repo.symbolicRef('HEAD', 'refs/heads/main')).returns.toEqualTypeOf<
        Promise<undefined>
      >();
    });
  });

  describe('remote.getUrl', () => {
    it('throws GitError for a missing remote by default', async () => {
      const repo = await initRepoWithCommit();

      const error = await repo.remote.getUrl('nope').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).context.exitCode).toBe(2);
    });

    it('returns undefined for a missing remote with allowMissing', async () => {
      const repo = await initRepoWithCommit();

      await expect(repo.remote.getUrl('nope', { allowMissing: true })).resolves.toBeUndefined();
      await expect(
        repo.remote.getUrl('nope', { allowMissing: true, push: true }),
      ).resolves.toBeUndefined();
    });

    it('returns the URL of an existing remote with allowMissing', async () => {
      const repo = await initRepoWithCommit();
      await repo.remote.add('origin', 'https://example.com/fetch.git');
      await repo.remote.setUrl('origin', 'https://example.com/push.git', { push: true });

      await expect(repo.remote.getUrl('origin', { allowMissing: true })).resolves.toBe(
        'https://example.com/fetch.git',
      );
      await expect(repo.remote.getUrl('origin', { allowMissing: true, push: true })).resolves.toBe(
        'https://example.com/push.git',
      );
    });

    it('still throws when the operation is aborted with allowMissing', async () => {
      const repo = await initRepoWithCommit();
      const controller = new AbortController();
      controller.abort();

      await expect(
        repo.remote.getUrl('nope', { allowMissing: true, signal: controller.signal }),
      ).rejects.toThrow(GitError);
    });

    it('returns undefined for a missing remote of a bare repository with allowMissing', async () => {
      const bare = (await git.init(join(tempDir, 'bare.git'), { bare: true })) as BareRepo;

      await expect(bare.remote.getUrl('nope', { allowMissing: true })).resolves.toBeUndefined();
      await expect(bare.remote.getUrl('nope')).rejects.toThrow(GitError);
    });

    it('narrows the return type by allowMissing', () => {
      const repo = {} as WorktreeRepo;
      expectTypeOf(() => repo.remote.getUrl('origin')).returns.toEqualTypeOf<Promise<string>>();
      expectTypeOf(() => repo.remote.getUrl('origin', { push: true })).returns.toEqualTypeOf<
        Promise<string>
      >();
      expectTypeOf(() =>
        repo.remote.getUrl('origin', { allowMissing: true }),
      ).returns.toEqualTypeOf<Promise<string | undefined>>();
      const flag = true as boolean;
      expectTypeOf(() =>
        repo.remote.getUrl('origin', { allowMissing: flag }),
      ).returns.toEqualTypeOf<Promise<string | undefined>>();
    });
  });
});
