/**
 * Git LFS operations against a real `git-lfs` binary.
 *
 * The other LFS tests use mock adapters, which prove the argv and the progress wiring but not
 * that Git LFS accepts the argv or that the parsers read its real output. These tests run a full
 * round trip: Git refs go through a local `file://` remote and LFS objects through a minimal
 * in-process LFS server (`test/support/lfs-server.ts`), so no network access is needed.
 *
 * Global configuration is isolated with a temporary `home`, so `git.lfs.install()` never touches
 * the user's own `~/.gitconfig`.
 *
 * When `git-lfs` is missing the suite is skipped, unless `TYPE_GIT_REQUIRE_LFS=true` (set in CI),
 * in which case it fails so that a skipped run cannot be mistaken for a passing one.
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LfsTestServer, startLfsServer } from '../../test/support/lfs-server.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { Git } from '../core/git.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitError, type LfsProgress } from '../core/types.js';
import { createGit } from './git-impl.js';

const USE_LEGACY_VERSION = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';
const REQUIRE_LFS = process.env.TYPE_GIT_REQUIRE_LFS === 'true';

function detectGitLfs(): boolean {
  try {
    execFileSync('git', ['lfs', 'version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const HAS_GIT_LFS = detectGitLfs();

if (REQUIRE_LFS && !HAS_GIT_LFS) {
  throw new Error('TYPE_GIT_REQUIRE_LFS=true but `git lfs version` failed: install git-lfs');
}

const POINTER_PREFIX = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\n/;
const SEMVER_PREFIX = /^\d+\.\d+\.\d+/;

/** Deterministic, incompressible content so the transfer moves real bytes. */
function payload(size: number, seed: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let state = seed;
  for (let i = 0; i < size; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    bytes[i] = state & 255;
  }
  return bytes;
}

function asWorktree(repo: Awaited<ReturnType<Git['open']>>): WorktreeRepo {
  if (!('workdir' in repo)) {
    throw new Error('Expected a worktree repository');
  }
  return repo;
}

function localObject(workdir: string, oid: string): string {
  return join(workdir, '.git', 'lfs', 'objects', oid.slice(0, 2), oid.slice(2, 4), oid);
}

/** Compare file content without a deep-equality walk over every byte (slow on megabytes). */
async function hasContent(path: string, expected: Uint8Array): Promise<boolean> {
  return Buffer.from(expected).equals(await readFile(path));
}

// The tests build on each other (upload, then push, then clone), so they run in order and are
// not meant to be selected one at a time.
// Each case and the setup run a chain of Git, git-lfs and HTTP round trips; the 5 s test default
// is too short on hosted macOS workers, where a case timed out at 5 s.
const lfsSuite = describe.sequential.skipIf(!HAS_GIT_LFS);
lfsSuite('Git LFS against real git-lfs', { timeout: 30_000 }, () => {
  // Git LFS prints byte counts rounded (1.75 MB as "1.8 MB"), so the sizes add up to a round total.
  const BIG = payload(1_500_000, 0x1234abcd);
  const SECOND = payload(300_000, 0x0badf00d);

  let tempDir: string;
  let home: string;
  let git: Git;
  let skipSmudgeGit: Git;
  let server: LfsTestServer;
  let originUrl: string;
  let source: WorktreeRepo;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-lfs-real-'));
    server = await startLfsServer();
    home = join(tempDir, 'home');
    await mkdir(home);
    git = await createGit({
      adapters: createNodeAdapters(),
      home,
      useLegacyVersion: USE_LEGACY_VERSION,
    });
    skipSmudgeGit = await createGit({
      adapters: createNodeAdapters(),
      home,
      env: { GIT_LFS_SKIP_SMUDGE: '1' },
      useLegacyVersion: USE_LEGACY_VERSION,
    });
    // Sets the clean/smudge filters in the temporary global config, so clones smudge.
    // `skipRepo` keeps git-lfs from installing hooks into the repository the tests run from.
    await git.lfs.install({ skipRepo: true });

    const originPath = join(tempDir, 'origin.git');
    await git.init(originPath, { bare: true, initialBranch: 'main' });
    originUrl = pathToFileURL(originPath).href;

    source = asWorktree(await git.init(join(tempDir, 'source'), { initialBranch: 'main' }));
    await source.config.set('user.name', 'LFS test');
    await source.config.set('user.email', 'lfs@example.com');
    await source.lfs.install();
    await source.lfs.track('*.bin');
    // .lfsconfig travels with the repository, so every clone finds the same LFS server.
    await writeFile(join(source.workdir, '.lfsconfig'), `[lfs]\n\turl = ${server.url}\n`);
    await writeFile(join(source.workdir, 'big.bin'), BIG);
    await writeFile(join(source.workdir, 'notes.txt'), 'not in LFS\n');
    await source.add(['.gitattributes', '.lfsconfig', 'big.bin', 'notes.txt']);
    await source.commit({ message: 'Add LFS file' });
    await source.remote.add('origin', originUrl);
  }, 30_000);

  afterAll(async () => {
    await server?.close();
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('reports the git-lfs version through both entry points', async () => {
    // Both return the version number alone, without the "git-lfs/" prefix or build details.
    const version = await git.lfs.version();
    expect(version).toMatch(SEMVER_PREFIX);
    expect(version).not.toMatch(/\s/);
    expect(await source.lfs.version()).toBe(version);
  });

  it('lists tracked patterns written by track()', async () => {
    await source.lfs.track('*.psd', { lockable: true });
    try {
      expect(await source.lfs.trackList()).toEqual([
        { pattern: '*.bin', source: '.gitattributes', lockable: false },
        { pattern: '*.psd', source: '.gitattributes', lockable: true },
      ]);
    } finally {
      await source.lfs.untrack('*.psd');
    }
    expect(await source.lfs.trackList()).toEqual([
      { pattern: '*.bin', source: '.gitattributes', lockable: false },
    ]);
    expect(await readFile(join(source.workdir, '.gitattributes'), 'utf8')).toContain(
      '*.bin filter=lfs diff=lfs merge=lfs -text',
    );
  });

  it('parses ls-files for a committed LFS object', async () => {
    const files = await source.lfs.lsFiles();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ path: 'big.bin', status: 'checked-out' });
    expect(files[0]?.oid).toMatch(/^[0-9a-f]{64}$/);
  });

  it('stores a pointer in Git, not the content', async () => {
    const blob = await source.raw(['cat-file', '-p', 'HEAD:big.bin']);
    expect(blob.stdout).toMatch(POINTER_PREFIX);
    expect(blob.stdout).toContain(`size ${BIG.length}\n`);
  });

  it('reports a staged LFS file in status()', async () => {
    await writeFile(join(source.workdir, 'second.bin'), SECOND);
    await source.add('second.bin');
    const status = await source.lfs.status();
    expect(status.files).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'second.bin' })]),
    );
    await source.commit({ message: 'Add second LFS file' });
  });

  it('pre-uploads every LFS object before the refs push', async () => {
    const progress: LfsProgress[] = [];
    const result = await source.lfsExtra.preUpload({
      onLfsProgress: (event) => progress.push(event),
    });
    expect(result).toEqual({
      uploadedCount: 2,
      uploadedBytes: BIG.length + SECOND.length,
      skippedCount: 0,
    });
    for (const file of await source.lfs.lsFiles()) {
      expect(server.objects.get(file.oid)?.length).toBeGreaterThan(0);
    }
    const last = progress.at(-1);
    expect(last).toMatchObject({ direction: 'upload', filesCompleted: 2, filesTotal: 2 });
    expect(last?.bytesSoFar).toBe(BIG.length + SECOND.length);

    // Objects already on the server are not sent again, but Git LFS still counts their size.
    const puts = server.requests.filter((request) => request.startsWith('PUT ')).length;
    const again = await source.lfsExtra.preUpload();
    expect(again).toEqual({
      uploadedCount: 2,
      uploadedBytes: BIG.length + SECOND.length,
      skippedCount: 0,
    });
    expect(server.requests.filter((request) => request.startsWith('PUT ')).length).toBe(puts);

    // Refs are pushed separately; the objects are already on the server.
    await source.push({ remote: 'origin', refspec: 'main', setUpstream: true });
  });

  it('clones with the smudge filter and restores the real content', async () => {
    const clonePath = join(tempDir, 'smudged');
    const clone = asWorktree(await git.clone(originUrl, clonePath));
    expect(await hasContent(join(clonePath, 'big.bin'), BIG)).toBe(true);
    expect(await hasContent(join(clonePath, 'second.bin'), SECOND)).toBe(true);
    const files = await clone.lfs.lsFiles();
    expect(files.map((f) => [f.path, f.status])).toEqual([
      ['big.bin', 'checked-out'],
      ['second.bin', 'checked-out'],
    ]);
  });

  it('pulls LFS content with progress after a skip-smudge clone', async () => {
    const clonePath = join(tempDir, 'pointers');
    const clone = asWorktree(await skipSmudgeGit.clone(originUrl, clonePath));
    expect(await readFile(join(clonePath, 'big.bin'), 'utf8')).toMatch(POINTER_PREFIX);
    expect((await clone.lfs.lsFiles()).map((f) => f.status)).toEqual([
      'not-checked-out',
      'not-checked-out',
    ]);

    const reopened = asWorktree(await git.open(clonePath));
    const progress: LfsProgress[] = [];
    await reopened.lfs.pull({ onLfsProgress: (event) => progress.push(event) });

    expect(await hasContent(join(clonePath, 'big.bin'), BIG)).toBe(true);
    expect(await hasContent(join(clonePath, 'second.bin'), SECOND)).toBe(true);
    expect((await reopened.lfs.lsFiles()).map((f) => f.status)).toEqual([
      'checked-out',
      'checked-out',
    ]);
    const downloads = progress.filter((event) => event.direction === 'download');
    expect(downloads.length).toBeGreaterThan(0);
    for (const event of downloads) {
      expect(event.filesCompleted).toBeLessThanOrEqual(event.filesTotal);
    }
    // Unlike push, `git lfs pull` and `fetch` may finish before their meter prints 100%, so
    // only the shape of each update is fixed here.
    for (const event of downloads) {
      expect(event.bytesSoFar).toBeLessThanOrEqual(BIG.length + SECOND.length);
    }
  });

  it('fetches and checks out objects as separate steps', async () => {
    const clonePath = join(tempDir, 'staged');
    const clone = asWorktree(await skipSmudgeGit.clone(originUrl, clonePath));
    const [big, second] = await clone.lfs.lsFiles();
    if (!(big && second)) {
      throw new Error('expected two LFS files');
    }
    expect(existsSync(localObject(clonePath, big.oid))).toBe(false);

    const progress: LfsProgress[] = [];
    await clone.lfs.fetch({ onLfsProgress: (event) => progress.push(event) });
    expect(existsSync(localObject(clonePath, big.oid))).toBe(true);
    expect(existsSync(localObject(clonePath, second.oid))).toBe(true);
    expect(progress.length).toBeGreaterThan(0);
    for (const event of progress) {
      expect(event.direction).toBe('download');
      expect(event.filesCompleted).toBeLessThanOrEqual(event.filesTotal);
    }
    // Fetching does not touch the working tree.
    expect(await readFile(join(clonePath, 'big.bin'), 'utf8')).toMatch(POINTER_PREFIX);

    const checkoutProgress: LfsProgress[] = [];
    await clone.lfs.checkout('second.bin', {
      onLfsProgress: (event) => checkoutProgress.push(event),
    });
    expect(checkoutProgress.length).toBeGreaterThan(0);
    expect(checkoutProgress.every((event) => event.direction === 'checkout')).toBe(true);
    expect(await hasContent(join(clonePath, 'second.bin'), SECOND)).toBe(true);
    expect(await readFile(join(clonePath, 'big.bin'), 'utf8')).toMatch(POINTER_PREFIX);
    await clone.lfs.checkout();
    expect(await hasContent(join(clonePath, 'big.bin'), BIG)).toBe(true);
  });

  it('pre-downloads the objects of a ref, all or by object ID', async () => {
    const whole = asWorktree(await skipSmudgeGit.clone(originUrl, join(tempDir, 'pre-whole')));
    const [big, second] = await whole.lfs.lsFiles();
    if (!(big && second)) {
      throw new Error('expected two LFS files');
    }
    const result = await whole.lfsExtra.preDownload({ ref: 'origin/main' });
    expect(result).toEqual({
      downloadedCount: 2,
      downloadedBytes: BIG.length + SECOND.length,
      skippedCount: 0,
    });
    expect(existsSync(localObject(whole.workdir, big.oid))).toBe(true);
    expect(existsSync(localObject(whole.workdir, second.oid))).toBe(true);
    // Fetching does not touch the working tree.
    expect(await readFile(join(whole.workdir, 'big.bin'), 'utf8')).toMatch(POINTER_PREFIX);
    // Everything is local now, so nothing is fetched again.
    expect(await whole.lfsExtra.preDownload({ ref: 'origin/main' })).toEqual({
      downloadedCount: 0,
      downloadedBytes: 0,
      skippedCount: 2,
    });

    const picked = asWorktree(await skipSmudgeGit.clone(originUrl, join(tempDir, 'pre-oids')));
    const subset = await picked.lfsExtra.preDownload({
      ref: 'origin/main',
      oids: [second.oid, 'f'.repeat(64)],
    });
    expect(subset).toEqual({ downloadedCount: 1, downloadedBytes: SECOND.length, skippedCount: 1 });
    expect(existsSync(localObject(picked.workdir, second.oid))).toBe(true);
    expect(existsSync(localObject(picked.workdir, big.oid))).toBe(false);
  });

  it('pre-downloads requested objects at paths that are special in --include patterns', async () => {
    // Names Windows cannot hold (`*`, `?`, a backslash, a trailing space) are added elsewhere.
    const names = [
      '[x].bin',
      '#hash.bin',
      '!bang.bin',
      'c,d.bin',
      'sp ace.bin',
      '日本.bin',
      'sub/dup.bin',
      'dup.bin',
      ...(process.platform === 'win32'
        ? []
        : ['st*r.bin', 'q?.bin', 'back\\slash.bin', 'trail.bin ', 'tab.bin\t']),
    ];
    const work = asWorktree(await git.init(join(tempDir, 'special'), { initialBranch: 'main' }));
    await work.config.set('user.name', 'LFS test');
    await work.config.set('user.email', 'lfs@example.com');
    await work.lfs.track('*.bin');
    await work.lfs.track('*.bin ');
    await work.lfs.track('*.bin\t');
    await writeFile(join(work.workdir, '.lfsconfig'), `[lfs]\n\turl = ${server.url}\n`);
    await mkdir(join(work.workdir, 'sub'));
    for (const [i, name] of names.entries()) {
      await writeFile(join(work.workdir, name), `special object ${i}\n`);
    }
    // A decoy that `c?d.bin` also matches, so it must not be requested.
    await writeFile(join(work.workdir, 'cxd.bin'), 'decoy\n');
    await work.add(['.']);
    await work.commit({ message: 'Add special LFS paths' });
    const specialOrigin = join(tempDir, 'special.git');
    await git.init(specialOrigin, { bare: true, initialBranch: 'main' });
    await work.remote.add('origin', pathToFileURL(specialOrigin).href);
    await work.push({ remote: 'origin', refspec: 'main' });

    const clone = asWorktree(
      await skipSmudgeGit.clone(pathToFileURL(specialOrigin).href, join(tempDir, 'special-clone')),
    );
    // Requested objects are fetched even where the fetch filters would leave them out.
    await clone.config.set('lfs.fetchexclude', '*');
    const files = await clone.lfs.lsFiles();
    const oidOf = (name: string) => files.find((file) => file.path === name)?.oid ?? '';
    // `sub/dup.bin` holds a different object from `dup.bin`; requesting only `dup.bin` must not
    // fetch it, as an unanchored pattern would.
    const wanted = names.filter((name) => name !== 'sub/dup.bin');
    const result = await clone.lfsExtra.preDownload({
      ref: 'origin/main',
      oids: wanted.map(oidOf),
      batchSize: 3,
    });
    expect(result.downloadedCount).toBe(wanted.length);
    expect(result.skippedCount).toBe(0);
    for (const name of wanted) {
      expect(existsSync(localObject(clone.workdir, oidOf(name)))).toBe(true);
    }
    expect(existsSync(localObject(clone.workdir, oidOf('sub/dup.bin')))).toBe(false);

    // A remote Git LFS cannot use throws instead of reporting the objects as skipped.
    await expect(
      clone.lfsExtra.preDownload({ ref: 'origin/main', remote: 'no-such-remote' }),
    ).rejects.toThrow(GitError);
  });

  it('pushes a single object with lfs.push --object-id', async () => {
    const clonePath = join(tempDir, 'pusher');
    const clone = asWorktree(await git.clone(originUrl, clonePath));
    await clone.config.set('user.name', 'LFS test');
    await clone.config.set('user.email', 'lfs@example.com');
    const third = payload(32_000, 0x5eed);
    await writeFile(join(clonePath, 'third.bin'), third);
    await clone.add('third.bin');
    await clone.commit({ message: 'Add third LFS file' });
    const entry = (await clone.lfs.lsFiles()).find((f) => f.path === 'third.bin');
    if (!entry) {
      throw new Error('third.bin is not tracked by LFS');
    }

    expect(server.objects.has(entry.oid)).toBe(false);
    await clone.lfs.push({ remote: 'origin', objectId: [entry.oid] });
    expect(Buffer.from(third).equals(server.objects.get(entry.oid) ?? new Uint8Array())).toBe(true);
  });

  it('runs prune --dry-run without removing referenced objects', async () => {
    const clonePath = join(tempDir, 'pruned');
    const clone = asWorktree(await git.clone(originUrl, clonePath));
    await clone.lfs.prune({ dryRun: true });
    for (const file of await clone.lfs.lsFiles()) {
      expect(existsSync(localObject(clonePath, file.oid))).toBe(true);
    }
  });

  it('reads lfs env from a configured repository', async () => {
    const env = await source.lfs.env();
    expect(env.lfsVersion).toMatch(SEMVER_PREFIX);
    expect(env.gitVersion).toMatch(SEMVER_PREFIX);
    expect(env.endpoint).toContain(server.url);
  });
});
