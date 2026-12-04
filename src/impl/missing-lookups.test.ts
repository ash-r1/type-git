/**
 * Lookups whose "not found" answer is a value, not an error:
 * `symbolicRef()` on a non-symbolic ref and `remote.getUrl()` with `allowMissing`.
 */

import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { Git } from '../core/git.js';
import type { BareRepo, WorktreeRepo } from '../core/repo.js';
import { GitError } from '../core/types.js';
import { createGit } from './git-impl.js';

describe('lookups that may find nothing', () => {
  let tempDir: string;
  let git: Git;

  beforeAll(async () => {
    git = await createGit({
      adapters: createNodeAdapters(),
      useLegacyVersion: process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true',
    });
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

    it('returns the target of a symbolic ref whose target does not exist', async () => {
      const repo = await initRepoWithCommit();
      await repo.symbolicRef('refs/heads/link', 'refs/heads/missing');

      await expect(repo.symbolicRef('refs/heads/link')).resolves.toBe('refs/heads/missing');
      await expect(repo.symbolicRef('refs/heads/link', undefined)).resolves.toBe(
        'refs/heads/missing',
      );
    });

    it('still throws for a symbolic ref loop (exit 128)', async () => {
      const repo = await initRepoWithCommit();
      await repo.symbolicRef('refs/heads/a', 'refs/heads/b');
      await repo.symbolicRef('refs/heads/b', 'refs/heads/a');

      const error = await repo.symbolicRef('refs/heads/a').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).context.exitCode).toBe(128);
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
  });

  describe('remote.getUrl', () => {
    it('throws GitError for a missing remote by default', async () => {
      const repo = await initRepoWithCommit();

      const error = await repo.remote.getUrl('nope').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      // Git 2.30+ exits with 2 for a missing remote; older Git dies with 128.
      expect([2, 128]).toContain((error as GitError).context.exitCode);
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

    it('returns the remote name for a remote with only a push URL, as Git does', async () => {
      const repo = await initRepoWithCommit();
      await repo.raw(['config', 'remote.pushonly.pushurl', 'https://example.com/push.git'], {
        throwOnNonZero: true,
      });

      await expect(repo.remote.getUrl('pushonly', { allowMissing: true })).resolves.toBe(
        'pushonly',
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

    it.skipIf(process.platform === 'win32')(
      'treats exit 128 as missing only when git remote does not know the name (Git < 2.30)',
      async () => {
        // Git before 2.30 dies with 128 for a missing remote. Emulate that for get-url.
        const shim = join(tempDir, 'git-shim.sh');
        await writeFile(
          shim,
          '#!/bin/sh\n' +
            'for a in "$@"; do\n' +
            '  if [ "$a" = get-url ]; then\n' +
            '    eval last=\\${$#}\n' +
            '    echo "fatal: No such remote \'$last\'" >&2; exit 128\n' +
            '  fi\n' +
            'done\n' +
            'exec git "$@"\n',
        );
        await chmod(shim, 0o755);
        const repo = await initRepoWithCommit();
        await repo.remote.add('origin', 'https://example.com/fetch.git');
        const legacyGit = await createGit({
          adapters: createNodeAdapters(),
          gitBinary: shim,
          useLegacyVersion: process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true',
        });
        const legacy = await legacyGit.open(repo.workdir);

        await expect(legacy.remote.getUrl('nope', { allowMissing: true })).resolves.toBeUndefined();
        // A remote that exists but fails with 128 still throws.
        const error = await legacy.remote
          .getUrl('origin', { allowMissing: true })
          .catch((e: unknown) => e);
        expect(error).toBeInstanceOf(GitError);
        expect((error as GitError).context.exitCode).toBe(128);
        await expect(legacy.remote.getUrl('nope')).rejects.toThrow(GitError);
      },
    );

    it('returns undefined for a missing remote of a bare repository with allowMissing', async () => {
      const bare = (await git.init(join(tempDir, 'bare.git'), { bare: true })) as BareRepo;

      await expect(bare.remote.getUrl('nope', { allowMissing: true })).resolves.toBeUndefined();
      await expect(bare.remote.getUrl('nope')).rejects.toThrow(GitError);
    });
  });
});
