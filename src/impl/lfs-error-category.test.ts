/**
 * Error categories of Git LFS transfers that fail, against real `git-lfs` and the in-process LFS
 * server of `test/support/lfs-server.ts` told to drop connections, corrupt content or refuse
 * uploads. The messages are git-lfs's own, so only a real git-lfs shows whether they are read.
 * Also aborts a transfer the server holds: git-lfs must end with Git (its connection closes) and
 * the same command succeed afterwards. On Windows, where Windows PowerShell ends git-lfs after Git,
 * the wait allows a minute (see abort-remote-helper.test.ts).
 *
 * Skipped without `git-lfs`, unless `TYPE_GIT_REQUIRE_LFS=true` (set in CI).
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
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
/** git-lfs before 3.0 pushes nothing, and succeeds, when `git lfs push` names no ref. */
const LFS_REQUIRES_REF: boolean =
  HAS_GIT_LFS &&
  Number(
    /git-lfs\/(\d+)/.exec(execFileSync('git', ['lfs', 'version'], { encoding: 'utf8' }))?.[1],
  ) >= 3;
const UPLOAD_LINE = /^LFS: Put "/m;
const CORRUPT_LINE = /^expected OID [0-9a-f]{64}, got /m;
const BATCH_LINE = /^batch response: /m;
const LFS_STOP_MS = process.platform === 'win32' ? 60_000 : 5000;

async function waitUntil(condition: () => boolean, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (condition()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return condition();
}

/** Start Windows PowerShell once, so that the first abort does not pay for its cold start. */
function warmWindowsPowerShell(): void {
  if (process.platform === 'win32') {
    const systemRoot = process.env.SystemRoot ?? 'C:\\Windows';
    execFileSync(
      join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      [
        '-NoProfile',
        '-Command',
        '$null = Get-CimInstance -ClassName Win32_Process -Property ProcessId',
      ],
      { stdio: 'ignore' },
    );
  }
}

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
    await initRepo(git, originPath, { bare: true, initialBranch: 'main' });
    source = asWorktree(await initRepo(git, join(tempDir, 'source'), { initialBranch: 'main' }));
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

  it.runIf(LFS_REQUIRES_REF)('reports the refusal git-lfs prints only on stdout', async () => {
    // `git lfs push <remote>` without a ref or --all prints why on stdout, not stderr.
    const error = await failure(() => tg.lfsPush(source, { remote: 'origin' }));
    expect(error.message).toBe('At least one ref must be supplied without --all');
  });

  it('names the objects a push is missing locally', async () => {
    const lonely = asWorktree(
      await initRepo(git, join(tempDir, 'lonely'), { initialBranch: 'main' }),
    );
    await tg.configSet(lonely, 'user.name', 'LFS test');
    await tg.configSet(lonely, 'user.email', 'lfs@example.com');
    await tg.lfsInstall(lonely);
    await writeFile(
      join(lonely.workdir, '.gitattributes'),
      '*.bin filter=lfs diff=lfs merge=lfs -text\n',
    );
    await writeFile(join(lonely.workdir, '.lfsconfig'), `[lfs]\n\turl = ${server.url}\n`);
    // A pointer whose object was never stored: `add` keeps a pointer as it is.
    const oid = createHash('sha256').update('never stored').digest('hex');
    await writeFile(
      join(lonely.workdir, 'gone.bin'),
      `version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize 12\n`,
    );
    await tg.add(lonely, ['.gitattributes', '.lfsconfig', 'gone.bin']);
    await tg.commit(lonely, { message: 'Add a pointer without its object' });
    await tg.remoteAdd(lonely, 'origin', pathToFileURL(join(tempDir, 'origin.git')).href);
    server.fault = undefined;
    const error = await failure(() => tg.lfsPush(lonely, { remote: 'origin', ref: 'main' }));
    expect(error.message, `stdout: ${error.context.stdout}`).toContain(
      `(missing) gone.bin (${oid})`,
    );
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

  it('names each object the server does not have, as lfs and not retryable', async () => {
    // The server answers 404 for an object it lacks in the batch response; `git lfs fetch` used
    // to give only its closing line as the message.
    server.fault = undefined;
    const oid = createHash('sha256').update(CONTENT).digest('hex');
    const stored = server.objects.get(oid);
    if (stored === undefined) {
      throw new Error('the server should hold the object');
    }
    const missing = asWorktree(
      await tg.clone(
        { ...git, env: { ...git.env, GIT_LFS_SKIP_SMUDGE: '1' } },
        pathToFileURL(join(tempDir, 'origin.git')).href,
        join(tempDir, 'missing'),
      ),
    );
    server.objects.delete(oid);
    try {
      for (const run of [() => tg.lfsFetch(missing), () => tg.lfsPull(missing)]) {
        const error = await failure(run);
        expect(error.message).toMatch(
          new RegExp(
            `^\\[${oid}\\] Object does not exist: \\[404\\] Object does not exist\n` +
              "[Ff]ailed to fetch some objects from '",
          ),
        );
        expectCategory(error, 'lfs', false);
      }
    } finally {
      server.objects.set(oid, stored);
    }
  });

  /**
   * Runs `run` with a signal, aborts it once the server holds an object transfer, and checks that
   * the call rejects as aborted and that git-lfs closes the held connection (it has ended).
   */
  async function abortWhileHeld(run: (signal: AbortSignal) => Promise<unknown>): Promise<void> {
    const controller = new AbortController();
    const settled = run(controller.signal).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    try {
      expect(await waitUntil(() => server.stalled > 0, 30_000)).toBe(true);
    } finally {
      // Abort and wait for the call also when the transfer never reached the server, so no
      // command outlives the test.
      controller.abort();
      await settled;
    }
    const error = await settled;
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('Aborted');
    expect(await waitUntil(() => server.stalled === 0, LFS_STOP_MS)).toBe(true);
  }

  it('aborts a download in progress, and pulls again afterwards', async () => {
    warmWindowsPowerShell();
    await rm(join(target.workdir, '.git', 'lfs', 'objects'), {
      recursive: true,
      force: true,
      maxRetries: 5,
    });
    server.fault = 'stall-download';
    await abortWhileHeld((signal) => tg.lfsPull(target, { signal }));
    server.fault = undefined;
    await tg.lfsPull(target);
    // The object is fetched again, not only left in the working tree by the earlier pull.
    const oid = createHash('sha256').update(CONTENT).digest('hex');
    const object = join(
      target.workdir,
      '.git',
      'lfs',
      'objects',
      oid.slice(0, 2),
      oid.slice(2, 4),
      oid,
    );
    expect(new Uint8Array(await readFile(object))).toEqual(CONTENT);
    expect(new Uint8Array(await readFile(join(target.workdir, 'data.bin')))).toEqual(CONTENT);
  }, 120_000);

  it('aborts an upload in progress, and pushes again afterwards', async () => {
    const more = CONTENT.map((byte) => byte ^ 0x5a);
    await writeFile(join(source.workdir, 'more.bin'), more);
    await tg.add(source, ['more.bin']);
    await tg.commit(source, { message: 'Add another LFS file' });
    server.fault = 'stall-upload';
    await abortWhileHeld((signal) => tg.lfsPush(source, { remote: 'origin', ref: 'main', signal }));
    server.fault = undefined;
    await tg.lfsPush(source, { remote: 'origin', ref: 'main' });
    expect(server.objects.has(createHash('sha256').update(more).digest('hex'))).toBe(true);
  }, 120_000);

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
