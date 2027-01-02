/**
 * Git LFS operations against a real `git-lfs` binary.
 *
 * The other LFS tests use mock adapters, which prove the argv and the progress wiring but not
 * that Git LFS accepts the argv or that the parsers read its real output. These tests run a full
 * round trip: Git refs go through a local `file://` remote and LFS objects through a minimal
 * in-process LFS server (`test/support/lfs-server.ts`), so no network access is needed.
 *
 * Global configuration is isolated with a temporary `home`, so `globalLfsInstall()` never touches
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
import * as tg from '../../test/support/api.js';
import { lfsAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { type LfsTestServer, startLfsServer } from '../../test/support/lfs-server.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitError, type LfsProgress } from '../core/types.js';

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

function asWorktree(repo: tg.Repo): WorktreeRepo {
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
describe.skipIf(!HAS_GIT_LFS).sequential('Git LFS against real git-lfs', () => {
  // Git LFS prints byte counts rounded (1.75 MB as "1.8 MB"), so the sizes add up to a round total.
  const BIG = payload(1_500_000, 0x1234abcd);
  const SECOND = payload(300_000, 0x0badf00d);

  let tempDir: string;
  let home: string;
  let git: GitContext;
  let skipSmudgeGit: GitContext;
  let server: LfsTestServer;
  let originUrl: string;
  let source: WorktreeRepo;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-lfs-real-'));
    server = await startLfsServer();
    home = join(tempDir, 'home');
    await mkdir(home);
    git = {
      runtime: createNodeAdapters(),
      home,
    };
    skipSmudgeGit = {
      runtime: createNodeAdapters(),
      home,
      env: { GIT_LFS_SKIP_SMUDGE: '1' },
    };
    // Sets the clean/smudge filters in the temporary global config, so clones smudge.
    // `skipRepo` keeps git-lfs from installing hooks into the repository the tests run from.
    await tg.globalLfsInstall(git, { skipRepo: true });

    const originPath = join(tempDir, 'origin.git');
    await initRepo(git, originPath, { bare: true, initialBranch: 'main' });
    originUrl = pathToFileURL(originPath).href;

    source = asWorktree(await initRepo(git, join(tempDir, 'source'), { initialBranch: 'main' }));
    await tg.configSet(source, 'user.name', 'LFS test');
    await tg.configSet(source, 'user.email', 'lfs@example.com');
    await tg.lfsInstall(source);
    await tg.lfsTrack(source, '*.bin');
    // .lfsconfig travels with the repository, so every clone finds the same LFS server.
    await writeFile(join(source.workdir, '.lfsconfig'), `[lfs]\n\turl = ${server.url}\n`);
    await writeFile(join(source.workdir, 'big.bin'), BIG);
    await writeFile(join(source.workdir, 'notes.txt'), 'not in LFS\n');
    await tg.add(source, ['.gitattributes', '.lfsconfig', 'big.bin', 'notes.txt']);
    await tg.commit(source, { message: 'Add LFS file' });
    await tg.remoteAdd(source, 'origin', originUrl);
  });

  afterAll(async () => {
    await server?.close();
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('reports the git-lfs version through both entry points', async () => {
    // Both return the version number alone, without the "git-lfs/" prefix or build details.
    const version = await tg.lfsVersion(git);
    expect(version).toMatch(SEMVER_PREFIX);
    expect(version).not.toMatch(/\s/);
    expect(await tg.lfsVersion(source)).toBe(version);
  });

  it('lists tracked patterns written by track()', async () => {
    await tg.lfsTrack(source, '*.psd', { lockable: true });
    try {
      expect(await tg.lfsTrackList(source)).toEqual([
        { pattern: '*.bin', source: '.gitattributes', lockable: false },
        { pattern: '*.psd', source: '.gitattributes', lockable: true },
      ]);
    } finally {
      await tg.lfsUntrack(source, '*.psd');
    }
    expect(await tg.lfsTrackList(source)).toEqual([
      { pattern: '*.bin', source: '.gitattributes', lockable: false },
    ]);
    expect(await readFile(join(source.workdir, '.gitattributes'), 'utf8')).toContain(
      '*.bin filter=lfs diff=lfs merge=lfs -text',
    );
  });

  it('parses ls-files for a committed LFS object', async () => {
    const files = await tg.lfsLsFiles(source);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ path: 'big.bin', status: 'checked-out' });
    expect(files[0]?.oid).toMatch(/^[0-9a-f]{64}$/);
  });

  it('stores a pointer in Git, not the content', async () => {
    const blob = await tg.raw(source, ['cat-file', '-p', 'HEAD:big.bin']);
    expect(blob.stdout).toMatch(POINTER_PREFIX);
    expect(blob.stdout).toContain(`size ${BIG.length}\n`);
  });

  it('reports a staged LFS file in status()', async () => {
    await writeFile(join(source.workdir, 'second.bin'), SECOND);
    await tg.add(source, 'second.bin');
    const status = await tg.lfsStatus(source);
    expect(status.files).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'second.bin' })]),
    );
    await tg.commit(source, { message: 'Add second LFS file' });
  });

  it('pre-uploads every LFS object before the refs push', async () => {
    const progress: LfsProgress[] = [];
    const result = await tg.lfsPreUpload(source, {
      onLfsProgress: (event) => progress.push(event),
    });
    expect(result).toEqual({
      uploadedCount: 2,
      uploadedBytes: BIG.length + SECOND.length,
      skippedCount: 0,
    });
    for (const file of await tg.lfsLsFiles(source)) {
      expect(server.objects.get(file.oid)?.length).toBeGreaterThan(0);
    }
    const last = progress.at(-1);
    expect(last).toMatchObject({ direction: 'upload', filesCompleted: 2, filesTotal: 2 });
    expect(last?.bytesSoFar).toBe(BIG.length + SECOND.length);

    // Objects already on the server are not sent again, but Git LFS still counts their size.
    const puts = server.requests.filter((request) => request.startsWith('PUT ')).length;
    const again = await tg.lfsPreUpload(source);
    expect(again).toEqual({
      uploadedCount: 2,
      uploadedBytes: BIG.length + SECOND.length,
      skippedCount: 0,
    });
    expect(server.requests.filter((request) => request.startsWith('PUT ')).length).toBe(puts);

    // Refs are pushed separately; the objects are already on the server.
    await tg.push(source, { remote: 'origin', refspec: 'main', setUpstream: true });
  });

  it('clones with the smudge filter and restores the real content', async () => {
    const clonePath = join(tempDir, 'smudged');
    const clone = asWorktree(await tg.clone(git, originUrl, clonePath));
    expect(await hasContent(join(clonePath, 'big.bin'), BIG)).toBe(true);
    expect(await hasContent(join(clonePath, 'second.bin'), SECOND)).toBe(true);
    const files = await tg.lfsLsFiles(clone);
    expect(files.map((f) => [f.path, f.status])).toEqual([
      ['big.bin', 'checked-out'],
      ['second.bin', 'checked-out'],
    ]);
  });

  it('pulls LFS content with progress after a skip-smudge clone', async () => {
    const clonePath = join(tempDir, 'pointers');
    const clone = asWorktree(await tg.clone(skipSmudgeGit, originUrl, clonePath));
    expect(await readFile(join(clonePath, 'big.bin'), 'utf8')).toMatch(POINTER_PREFIX);
    expect((await tg.lfsLsFiles(clone)).map((f) => f.status)).toEqual([
      'not-checked-out',
      'not-checked-out',
    ]);

    const reopened = asWorktree(await tg.openRepo(git, clonePath));
    const progress: LfsProgress[] = [];
    await tg.lfsPull(reopened, { onLfsProgress: (event) => progress.push(event) });

    expect(await hasContent(join(clonePath, 'big.bin'), BIG)).toBe(true);
    expect(await hasContent(join(clonePath, 'second.bin'), SECOND)).toBe(true);
    expect((await tg.lfsLsFiles(reopened)).map((f) => f.status)).toEqual([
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
    const clone = asWorktree(await tg.clone(skipSmudgeGit, originUrl, clonePath));
    const [big, second] = await tg.lfsLsFiles(clone);
    if (!(big && second)) {
      throw new Error('expected two LFS files');
    }
    expect(existsSync(localObject(clonePath, big.oid))).toBe(false);
    expect(big).toMatchObject({ status: 'not-checked-out', downloaded: false });

    const progress: LfsProgress[] = [];
    await tg.lfsFetch(clone, { onLfsProgress: (event) => progress.push(event) });
    expect(existsSync(localObject(clonePath, big.oid))).toBe(true);
    // Fetched but not checked out: `downloaded` tells it apart from a pointer with no object.
    expect(
      (await tg.lfsLsFiles(clone)).map(({ status, downloaded }) => ({ status, downloaded })),
    ).toEqual([
      { status: 'not-checked-out', downloaded: true },
      { status: 'not-checked-out', downloaded: true },
    ]);
    expect(existsSync(localObject(clonePath, second.oid))).toBe(true);
    expect(progress.length).toBeGreaterThan(0);
    for (const event of progress) {
      expect(event.direction).toBe('download');
      expect(event.filesCompleted).toBeLessThanOrEqual(event.filesTotal);
    }
    // Fetching does not touch the working tree.
    expect(await readFile(join(clonePath, 'big.bin'), 'utf8')).toMatch(POINTER_PREFIX);

    const checkoutProgress: LfsProgress[] = [];
    await tg.lfsCheckout(clone, 'second.bin', {
      onLfsProgress: (event) => checkoutProgress.push(event),
    });
    expect(checkoutProgress.length).toBeGreaterThan(0);
    expect(checkoutProgress.every((event) => event.direction === 'checkout')).toBe(true);
    expect(await hasContent(join(clonePath, 'second.bin'), SECOND)).toBe(true);
    expect(await readFile(join(clonePath, 'big.bin'), 'utf8')).toMatch(POINTER_PREFIX);
    await tg.lfsCheckout(clone);
    expect(await hasContent(join(clonePath, 'big.bin'), BIG)).toBe(true);
  });

  it('pre-downloads the objects of a ref, all or by object ID', async () => {
    const whole = asWorktree(await tg.clone(skipSmudgeGit, originUrl, join(tempDir, 'pre-whole')));
    const [big, second] = await tg.lfsLsFiles(whole);
    if (!(big && second)) {
      throw new Error('expected two LFS files');
    }
    const result = await tg.lfsPreDownload(whole, { ref: 'origin/main' });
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
    expect(await tg.lfsPreDownload(whole, { ref: 'origin/main' })).toEqual({
      downloadedCount: 0,
      downloadedBytes: 0,
      skippedCount: 2,
    });

    const picked = asWorktree(await tg.clone(skipSmudgeGit, originUrl, join(tempDir, 'pre-oids')));
    const subset = await tg.lfsPreDownload(picked, {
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
    const work = asWorktree(
      await initRepo(git, join(tempDir, 'special'), { initialBranch: 'main' }),
    );
    await tg.configSet(work, 'user.name', 'LFS test');
    await tg.configSet(work, 'user.email', 'lfs@example.com');
    await tg.lfsTrack(work, '*.bin');
    await tg.lfsTrack(work, '*.bin ');
    await tg.lfsTrack(work, '*.bin\t');
    await writeFile(join(work.workdir, '.lfsconfig'), `[lfs]\n\turl = ${server.url}\n`);
    await mkdir(join(work.workdir, 'sub'));
    for (const [i, name] of names.entries()) {
      await writeFile(join(work.workdir, name), `special object ${i}\n`);
    }
    // A decoy that `c?d.bin` also matches, so it must not be requested.
    await writeFile(join(work.workdir, 'cxd.bin'), 'decoy\n');
    await tg.add(work, ['.']);
    await tg.commit(work, { message: 'Add special LFS paths' });
    const specialOrigin = join(tempDir, 'special.git');
    await initRepo(git, specialOrigin, { bare: true, initialBranch: 'main' });
    await tg.remoteAdd(work, 'origin', pathToFileURL(specialOrigin).href);
    await tg.push(work, { remote: 'origin', refspec: 'main' });

    const clone = asWorktree(
      await tg.clone(
        skipSmudgeGit,
        pathToFileURL(specialOrigin).href,
        join(tempDir, 'special-clone'),
      ),
    );
    // Requested objects are fetched even where the fetch filters would leave them out.
    await tg.configSet(clone, 'lfs.fetchexclude', '*');
    const files = await tg.lfsLsFiles(clone);
    const oidOf = (name: string) => files.find((file) => file.path === name)?.oid ?? '';
    // `sub/dup.bin` holds a different object from `dup.bin`; requesting only `dup.bin` must not
    // fetch it, as an unanchored pattern would.
    const wanted = names.filter((name) => name !== 'sub/dup.bin');
    const result = await tg.lfsPreDownload(clone, {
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
      tg.lfsPreDownload(clone, { ref: 'origin/main', remote: 'no-such-remote' }),
    ).rejects.toThrow(GitError);
  });

  it('lists the objects a dry-run push would send', async () => {
    const clonePath = join(tempDir, 'push-dry-run');
    const clone = asWorktree(await tg.clone(git, originUrl, clonePath));
    await tg.configSet(clone, 'user.name', 'LFS test');
    await tg.configSet(clone, 'user.email', 'lfs@example.com');
    // Git LFS prints `<oid> => <path>`; a directory holding ` => ` stays in the path. Windows
    // refuses `>` in a name, so the directory there only holds the spaces.
    const dir = process.platform === 'win32' ? 'dir = x' : 'dir => x';
    await mkdir(join(clonePath, dir));
    await writeFile(join(clonePath, dir, 'planned.bin'), payload(8_000, 0xd1d1));
    await tg.add(clone, `${dir}/planned.bin`);
    // A name that is not valid UTF-8 (Linux only: macOS and Windows refuse one) comes back in
    // Git's quoted form, its byte kept.
    const latin1 = process.platform === 'linux';
    if (latin1) {
      await writeFile(
        Buffer.concat([Buffer.from(`${clonePath}/caf`), Buffer.from([0xe9]), Buffer.from('.bin')]),
        payload(8_000, 0xe9e9),
      );
      await tg.raw(clone, ['add', '--all']);
    }
    await tg.commit(clone, { message: 'Add planned LFS file' });
    const files = await tg.lfsLsFiles(clone);
    const entry = files.find((f) => f.path === `${dir}/planned.bin`);
    if (!entry) {
      throw new Error('planned.bin is not tracked by LFS');
    }
    // lfsLsFiles reads its output as text, so only the start of that name is matched here.
    const quoted = files.find((f) => f.path.startsWith('caf'));
    if (latin1 && !quoted) {
      throw new Error('the Latin-1 name is not tracked by LFS');
    }

    const planned = await tg.lfsPush(clone, { remote: 'origin', ref: 'main', dryRun: true });
    expect(planned).toEqual(
      expect.arrayContaining([{ oid: entry.oid, path: `${dir}/planned.bin` }]),
    );
    if (quoted) {
      expect(planned).toContainEqual({ oid: quoted.oid, path: '"caf\\351.bin"' });
    }
    expect(planned).toHaveLength(latin1 ? 2 : 1);
    expect(server.objects.has(entry.oid)).toBe(false);
    expect(await tg.lfsPush(clone, { remote: 'origin', ref: 'main' })).toBeUndefined();
    expect(server.objects.has(entry.oid)).toBe(true);
  });

  it('pushes a single object with lfsPush objectId', async () => {
    const clonePath = join(tempDir, 'pusher');
    const clone = asWorktree(await tg.clone(git, originUrl, clonePath));
    await tg.configSet(clone, 'user.name', 'LFS test');
    await tg.configSet(clone, 'user.email', 'lfs@example.com');
    const third = payload(32_000, 0x5eed);
    await writeFile(join(clonePath, 'third.bin'), third);
    await tg.add(clone, 'third.bin');
    await tg.commit(clone, { message: 'Add third LFS file' });
    const entry = (await tg.lfsLsFiles(clone)).find((f) => f.path === 'third.bin');
    if (!entry) {
      throw new Error('third.bin is not tracked by LFS');
    }

    expect(server.objects.has(entry.oid)).toBe(false);
    await tg.lfsPush(clone, { remote: 'origin', objectId: [entry.oid] });
    expect(Buffer.from(third).equals(server.objects.get(entry.oid) ?? new Uint8Array())).toBe(true);
  });

  it('pushes only what the remote lacks unless all is set, as git lfs push does', async () => {
    const clonePath = join(tempDir, 'push-all');
    const clone = asWorktree(await tg.clone(git, originUrl, clonePath));
    await tg.configSet(clone, 'user.name', 'LFS test');
    await tg.configSet(clone, 'user.email', 'lfs@example.com');
    const [old] = await tg.lfsLsFiles(clone);
    const kept = old && server.objects.get(old.oid);
    if (!(old && kept)) {
      throw new Error('expected an LFS object on the server');
    }
    await writeFile(join(clonePath, 'fourth.bin'), payload(16_000, 0xf0f0));
    await tg.add(clone, 'fourth.bin');
    await tg.commit(clone, { message: 'Add fourth LFS file' });
    const fourth = (await tg.lfsLsFiles(clone)).find((f) => f.path === 'fourth.bin');
    if (!fourth) {
      throw new Error('fourth.bin is not tracked by LFS');
    }
    // origin/main reaches the old object, so a push of main does not send it again.
    server.objects.delete(old.oid);
    try {
      await tg.lfsPush(clone, { remote: 'origin', ref: 'main' });
      expect(server.objects.has(fourth.oid)).toBe(true);
      expect(server.objects.has(old.oid)).toBe(false);
      await tg.lfsPush(clone, { remote: 'origin', ref: 'main', all: true });
      expect(server.objects.has(old.oid)).toBe(true);
    } finally {
      server.objects.set(old.oid, kept);
    }
  });

  it('runs prune --dry-run without removing referenced objects', async () => {
    const clonePath = join(tempDir, 'pruned');
    const clone = asWorktree(await tg.clone(git, originUrl, clonePath));
    await tg.lfsPrune(clone, { dryRun: true });
    for (const file of await tg.lfsLsFiles(clone)) {
      expect(existsSync(localObject(clonePath, file.oid))).toBe(true);
    }
  });

  it('counts what prune removes and stops when the remote lacks an object', async () => {
    const clonePath = join(tempDir, 'prune-verify');
    const clone = asWorktree(await tg.clone(git, originUrl, clonePath));
    await tg.configSet(clone, 'user.name', 'LFS test');
    await tg.configSet(clone, 'user.email', 'lfs@example.com');
    const oids: string[] = [];
    for (const seed of [0x1001, 0x1002, 0x1003]) {
      await writeFile(join(clonePath, 'versions.bin'), payload(4_000, seed));
      await tg.add(clone, 'versions.bin');
      await tg.commit(clone, { message: `versions.bin ${seed}` });
      const entry = (await tg.lfsLsFiles(clone)).find((f) => f.path === 'versions.bin');
      if (!entry) {
        throw new Error('versions.bin is not tracked by LFS');
      }
      oids.push(entry.oid);
    }
    await tg.push(clone, { remote: 'origin', refspec: 'main' });
    const [first, second, current] = oids as [string, string, string];

    const plan = await tg.lfsPrune(clone, { dryRun: true });
    expect(plan.pruned).toBe(2);
    expect(plan.localObjects).toBe((plan.retained ?? Number.NaN) + 2);
    expect(plan.prunedSize).toMatch(/^\d+(?:\.\d+)? [KMG]?B$/);
    // With --verbose, the object list replaces the count line, so the count is left undefined.
    expect(await tg.lfsPrune(clone, { dryRun: true, verbose: true })).toEqual({
      localObjects: plan.localObjects,
      retained: plan.retained,
      pruned: undefined,
    });

    const kept = server.objects.get(first);
    if (!kept) {
      throw new Error('the server did not receive the first version');
    }
    server.objects.delete(first);
    try {
      const refused = await tg.lfsPrune(clone, { verifyRemote: true }).catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(GitError);
      expect(refused).toMatchObject({ context: { exitCode: 2 } });
      expect((refused as GitError).context.stderr).toContain(first);
      for (const oid of oids) {
        expect(existsSync(localObject(clonePath, oid))).toBe(true);
      }

      if (lfsAtLeast(3, 5)) {
        const partial = await tg.lfsPrune(clone, {
          verifyRemote: true,
          whenUnverified: 'continue',
        });
        expect(partial).toMatchObject({ pruned: 1, verifiedWithRemote: 1, notOnRemote: 1 });
        expect(existsSync(localObject(clonePath, first))).toBe(true);
        expect(existsSync(localObject(clonePath, second))).toBe(false);
      }
    } finally {
      server.objects.set(first, kept);
    }

    const done = await tg.lfsPrune(clone, { verifyRemote: true });
    expect(done.pruned).toBe(lfsAtLeast(3, 5) ? 1 : 2);
    expect(existsSync(localObject(clonePath, first))).toBe(false);
    expect(existsSync(localObject(clonePath, current))).toBe(true);
  });

  it('reads lfs env from a configured repository', async () => {
    const env = await tg.lfsEnv(source);
    expect(env.lfsVersion).toMatch(SEMVER_PREFIX);
    expect(env.gitVersion).toMatch(SEMVER_PREFIX);
    expect(env.endpoint).toContain(server.url);
  });
});
