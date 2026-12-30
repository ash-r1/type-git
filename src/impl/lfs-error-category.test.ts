/**
 * Error categories of Git LFS transfers that fail, against real `git-lfs` and the in-process LFS
 * server of `test/support/lfs-server.ts` told to drop connections, corrupt content or refuse
 * uploads. The messages are git-lfs's own, so only a real git-lfs shows whether they are read.
 *
 * Skipped without `git-lfs`, unless `TYPE_GIT_REQUIRE_LFS=true` (set in CI).
 */

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { type LfsTestServer, startLfsServer } from '../../test/support/lfs-server.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitError, type GitErrorCategory } from '../core/types.js';

function detectGitLfs(): boolean {
  try {
    execFileSync('git', ['lfs', 'version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const HAS_GIT_LFS: boolean = detectGitLfs();
const UPLOAD_LINE = /^LFS: Put "/m;
const CORRUPT_LINE = /^expected OID [0-9a-f]{64}, got /m;
const BATCH_LINE = /^batch response: /m;

if (process.env.TYPE_GIT_REQUIRE_LFS === 'true' && !HAS_GIT_LFS) {
  throw new Error('TYPE_GIT_REQUIRE_LFS=true but `git lfs version` failed: install git-lfs');
}

function asWorktree(repo: tg.Repo): WorktreeRepo {
  if (!('workdir' in repo)) {
    throw new Error('Expected a worktree repository');
  }
  return repo;
}

/** A port nothing listens on: one the system handed out and that was closed again. */
async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (address === null || typeof address === 'string') {
    throw new Error('Expected a TCP address');
  }
  return address.port;
}

describe.skipIf(!HAS_GIT_LFS).sequential('Git LFS transfer error categories', () => {
  // Incompressible, so that a download is still running after the first 64 KiB.
  const CONTENT = new Uint8Array(1_000_000).map((_, i) => (i * 2654435761) >>> 24);

  let tempDir: string;
  let git: GitContext;
  let server: LfsTestServer;
  let source: WorktreeRepo;
  let target: WorktreeRepo;

  async function failure(run: () => Promise<unknown>): Promise<GitError> {
    const error = await run().then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return error as GitError;
  }

  /** A server out of space and corrupted content stay `lfs` but are not retryable. */
  function expectCategory(error: GitError, category: GitErrorCategory, retryable = true): void {
    expect(error.category, `stderr: ${error.context.stderr}`).toBe(category);
    expect(error.isRetryable()).toBe(retryable);
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-lfs-errors-'));
    server = await startLfsServer();
    const home = join(tempDir, 'home');
    await mkdir(home);
    git = { runtime: createNodeAdapters(), home, env: { GIT_TERMINAL_PROMPT: '0' } };
    await tg.globalLfsInstall(git, { skipRepo: true });
    // In the global file rather than GIT_CONFIG_COUNT, which Git before 2.31 ignores (git-lfs then
    // retries a failed smudge in clone 8 times); clone has no repository to set it in beforehand.
    await tg.globalConfigSetRaw(git, 'lfs.transfer.maxretries', '1');

    const originPath = join(tempDir, 'origin.git');
    await tg.init(git, originPath, { bare: true, initialBranch: 'main' });
    source = asWorktree(await tg.init(git, join(tempDir, 'source'), { initialBranch: 'main' }));
    await tg.configSet(source, 'user.name', 'LFS test');
    await tg.configSet(source, 'user.email', 'lfs@example.com');
    await tg.lfsInstall(source);
    await tg.lfsTrack(source, '*.bin');
    await writeFile(join(source.workdir, '.lfsconfig'), `[lfs]\n\turl = ${server.url}\n`);
    await writeFile(join(source.workdir, 'data.bin'), CONTENT);
    await tg.add(source, ['.gitattributes', '.lfsconfig', 'data.bin']);
    await tg.commit(source, { message: 'Add LFS file' });
    await tg.remoteAdd(source, 'origin', pathToFileURL(originPath).href);
    // git-lfs retries a broken transfer eight times with a growing delay; once is enough here
    // (the delay before it is a quarter of a second).
    await tg.configSetRaw(source, 'lfs.transfer.maxretries', '1');
  });

  afterAll(async () => {
    await server?.close();
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('classifies an upload the server cuts off as network', async () => {
    server.fault = 'cut-upload';
    const error = await failure(() => tg.lfsPush(source, { remote: 'origin', ref: 'main' }));
    expect(error.context.stderr).toMatch(UPLOAD_LINE);
    expectCategory(error, 'network');
  });

  it('classifies a 507 for an uploaded object as lfs, not retryable', async () => {
    server.fault = 'store-full';
    expectCategory(
      await failure(() => tg.lfsPush(source, { remote: 'origin', ref: 'main' })),
      'lfs',
      false,
    );
  });

  it('classifies a download the server cuts off as network, and corrupted content as lfs (not retryable)', async () => {
    server.fault = undefined;
    await tg.lfsPush(source, { remote: 'origin', ref: 'main' });
    await tg.push(source, { remote: 'origin', refspec: 'main' });
    target = asWorktree(
      await tg.clone(
        { ...git, env: { ...git.env, GIT_LFS_SKIP_SMUDGE: '1' } },
        pathToFileURL(join(tempDir, 'origin.git')).href,
        join(tempDir, 'target'),
      ),
    );
    await tg.configSetRaw(target, 'lfs.transfer.maxretries', '1');

    server.fault = 'cut-download';
    expectCategory(await failure(() => tg.lfsPull(target)), 'network');

    server.fault = 'corrupt-download';
    const corrupt = await failure(() => tg.lfsPull(target));
    expect(corrupt.context.stderr).toMatch(CORRUPT_LINE);
    expectCategory(corrupt, 'lfs', false);

    server.fault = undefined;
    await tg.lfsPull(target);
  });

  it('classifies a failed smudge in clone like the same failure in lfsPull', async () => {
    const origin = pathToFileURL(join(tempDir, 'origin.git')).href;
    const cases: [LfsTestServer['fault'], GitErrorCategory, boolean][] = [
      ['cut-download', 'network', true],
      ['corrupt-download', 'lfs', false],
    ];
    for (const [fault, category, retryable] of cases) {
      server.fault = fault;
      const error = await failure(() => tg.clone(git, origin, join(tempDir, `smudge-${fault}`)));
      expect(error.context.stderr).toMatch(/Smudge error: /);
      expectCategory(error, category, retryable);
    }
    server.fault = undefined;
  });

  it('classifies an LFS server that refuses the connection as network', async () => {
    const port = await closedPort();
    await tg.configSetRaw(target, 'lfs.url', `http://127.0.0.1:${port}/repo.git/info/lfs`);
    await rm(join(target.workdir, '.git', 'lfs', 'objects'), {
      recursive: true,
      force: true,
      maxRetries: 5,
    });
    const error = await failure(() => tg.lfsPull(target));
    expect(error.context.stderr).toMatch(BATCH_LINE);
    expectCategory(error, 'network');
  });
});
