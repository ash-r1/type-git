/**
 * Lookups whose "not found" answer is a value, not an error:
 * `symbolicRef()` on a non-symbolic ref and `remote.getUrl()` with `allowMissing`.
 */

import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { BareRepo, WorktreeRepo } from '../core/repo.js';
import { GitError } from '../core/types.js';

describe('lookups that may find nothing', () => {
  let tempDir: string;
  let git: GitContext;

  beforeAll(async () => {
    git = {
      runtime: createNodeAdapters(),
    };
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-missing-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function initRepoWithCommit(): Promise<WorktreeRepo> {
    const repo = (await tg.init(git, join(tempDir, 'repo'))) as WorktreeRepo;
    await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
    await tg.raw(repo, ['config', 'user.name', 'Test User']);
    await tg.raw(repo, ['commit', '--allow-empty', '-m', 'initial'], { throwOnNonZero: true });
    return repo;
  }

  describe('symbolicRef', () => {
    it('reads the target of a symbolic ref', async () => {
      const repo = await initRepoWithCommit();
      const branch = (await tg.raw(repo, ['symbolic-ref', 'HEAD'])).stdout.trim();

      await expect(tg.symbolicRef(repo, 'HEAD')).resolves.toBe(branch);
    });

    it('returns undefined for a detached HEAD instead of throwing', async () => {
      const repo = await initRepoWithCommit();
      await tg.raw(repo, ['checkout', '--detach'], { throwOnNonZero: true });

      await expect(tg.symbolicRef(repo, 'HEAD')).resolves.toBeUndefined();
    });

    it('returns undefined for a ref that is not symbolic or does not exist', async () => {
      const repo = await initRepoWithCommit();
      await tg.raw(repo, ['update-ref', 'refs/heads/plain', 'HEAD'], { throwOnNonZero: true });

      await expect(tg.symbolicRef(repo, 'refs/heads/plain')).resolves.toBeUndefined();
      await expect(tg.symbolicRef(repo, 'refs/heads/missing')).resolves.toBeUndefined();
    });

    it('returns the target of a symbolic ref whose target does not exist', async () => {
      const repo = await initRepoWithCommit();
      await tg.symbolicRef(repo, 'refs/heads/link', 'refs/heads/missing');

      await expect(tg.symbolicRef(repo, 'refs/heads/link')).resolves.toBe('refs/heads/missing');
      await expect(tg.symbolicRef(repo, 'refs/heads/link', undefined)).resolves.toBe(
        'refs/heads/missing',
      );
    });

    it('still throws for a symbolic ref loop (exit 128)', async () => {
      const repo = await initRepoWithCommit();
      await tg.symbolicRef(repo, 'refs/heads/a', 'refs/heads/b');
      await tg.symbolicRef(repo, 'refs/heads/b', 'refs/heads/a');

      const error = await tg.symbolicRef(repo, 'refs/heads/a').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).context.exitCode).toBe(128);
    });

    it('still throws for an invalid ref name (exit 128)', async () => {
      const repo = await initRepoWithCommit();

      const error = await tg.symbolicRef(repo, 'bad name').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).context.exitCode).toBe(128);
    });

    it('sets a symbolic ref and resolves to undefined', async () => {
      const repo = await initRepoWithCommit();
      await tg.raw(repo, ['branch', 'other'], { throwOnNonZero: true });

      await expect(tg.symbolicRef(repo, 'HEAD', 'refs/heads/other')).resolves.toBeUndefined();
      await expect(tg.symbolicRef(repo, 'HEAD')).resolves.toBe('refs/heads/other');
    });

    it('still throws when the operation is aborted', async () => {
      const repo = await initRepoWithCommit();
      const controller = new AbortController();
      controller.abort();

      await expect(
        tg.symbolicRef(repo, 'HEAD', undefined, { signal: controller.signal }),
      ).rejects.toThrow(GitError);
    });
  });

  describe('remoteGetUrl', () => {
    it('throws GitError for a missing remote by default', async () => {
      const repo = await initRepoWithCommit();

      const error = await tg.remoteGetUrl(repo, 'nope').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      // Git 2.30+ exits with 2 for a missing remote; older Git dies with 128.
      expect([2, 128]).toContain((error as GitError).context.exitCode);
    });

    /** Git 2.30+ exits with 2 for a missing remote; older Git exits with 128, which throws. */
    async function expectMissing(call: Promise<unknown>): Promise<void> {
      if (gitAtLeast(2, 30)) {
        await expect(call).resolves.toBeUndefined();
      } else {
        await expect(call).rejects.toMatchObject({ context: { exitCode: 128 } });
      }
    }

    it('returns undefined for a missing remote with allowMissing', async () => {
      const repo = await initRepoWithCommit();

      await expectMissing(tg.remoteGetUrl(repo, 'nope', { allowMissing: true }));
      await expectMissing(tg.remoteGetUrl(repo, 'nope', { allowMissing: true, push: true }));
    });

    it('returns the URL of an existing remote with allowMissing', async () => {
      const repo = await initRepoWithCommit();
      await tg.remoteAdd(repo, 'origin', 'https://example.com/fetch.git');
      await tg.remoteSetUrl(repo, 'origin', 'https://example.com/push.git', { push: true });

      await expect(tg.remoteGetUrl(repo, 'origin', { allowMissing: true })).resolves.toBe(
        'https://example.com/fetch.git',
      );
      await expect(
        tg.remoteGetUrl(repo, 'origin', { allowMissing: true, push: true }),
      ).resolves.toBe('https://example.com/push.git');
    });

    it('returns the remote name for a remote with only a push URL, as Git does', async () => {
      const repo = await initRepoWithCommit();
      await tg.raw(repo, ['config', 'remote.pushonly.pushurl', 'https://example.com/push.git'], {
        throwOnNonZero: true,
      });

      await expect(tg.remoteGetUrl(repo, 'pushonly', { allowMissing: true })).resolves.toBe(
        'pushonly',
      );
    });

    it('still throws when the operation is aborted with allowMissing', async () => {
      const repo = await initRepoWithCommit();
      const controller = new AbortController();
      controller.abort();

      await expect(
        tg.remoteGetUrl(repo, 'nope', { allowMissing: true, signal: controller.signal }),
      ).rejects.toThrow(GitError);
    });

    it.skipIf(process.platform === 'win32')(
      'throws for exit 128 with one Git process, as Git before 2.30 exits for a missing remote',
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
        await tg.remoteAdd(repo, 'origin', 'https://example.com/fetch.git');
        const legacyGit = {
          runtime: createNodeAdapters(),
          gitBinary: shim,
        };
        const legacy = await tg.openRepo(legacyGit, repo.workdir);

        // Exit 128 is also every other failure, so it is not read as a missing remote.
        for (const name of ['nope', 'origin']) {
          const error = await tg
            .remoteGetUrl(legacy, name, { allowMissing: true })
            .catch((e: unknown) => e);
          expect(error).toBeInstanceOf(GitError);
          expect((error as GitError).context.exitCode).toBe(128);
        }
        await expect(tg.remoteGetUrl(legacy, 'nope')).rejects.toThrow(GitError);
      },
    );

    it('returns undefined for a missing remote of a bare repository with allowMissing', async () => {
      const bare = (await tg.init(git, join(tempDir, 'bare.git'), { bare: true })) as BareRepo;

      await expectMissing(tg.remoteGetUrl(bare, 'nope', { allowMissing: true }));
      await expect(tg.remoteGetUrl(bare, 'nope')).rejects.toThrow(GitError);
    });
  });
});
