/**
 * remotePrune() reports what --dry-run would prune, and submoduleList() splits each line of
 * `git submodule status` into its state, its commit and the rest as Git printed it, whatever the
 * paths and describe parts hold.
 */

import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';

const env = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};

/** What follows `<state><object ID> ` on each line `git submodule status` prints. */
async function printedRests(repo: WorktreeRepo): Promise<string[]> {
  const status = await tg.raw(repo, ['submodule', 'status']);
  return status.stdout
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => line.replace(/^[ +\-U][0-9a-f]+ /, ''));
}

describe('remotePrune dry run and submodule names', () => {
  let base: string;
  let git: GitContext;

  beforeAll(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-prune-submodule-')));
    git = { runtime: createNodeAdapters(), env };
  }, 60_000);

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('lists the branches a dry run would prune, and prunes none', async () => {
    const origin = await tg.init(git, join(base, 'origin'), { initialBranch: 'main' });
    await tg.raw(origin, ['commit', '--allow-empty', '-m', 'o']);
    await tg.raw(origin, ['branch', 'gone']);
    const clone = (await tg.clone(git, join(base, 'origin'), join(base, 'clone'))) as WorktreeRepo;
    await tg.raw(origin, ['branch', '-D', 'gone']);
    expect(await tg.remotePrune(clone, 'origin', { dryRun: true })).toEqual(['origin/gone']);
    expect(await tg.refExists(clone, 'refs/remotes/origin/gone')).toBe(true);
    expect(await tg.remotePrune(clone, 'origin')).toEqual(['origin/gone']);
    expect(await tg.refExists(clone, 'refs/remotes/origin/gone')).toBe(false);
    expect(await tg.remotePrune(clone, 'origin', { dryRun: true })).toEqual([]);
  });

  it('lists each submodule with its state and describe part', async () => {
    const sub = await tg.init(git, join(base, 'sub'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const parent = await tg.init(git, join(base, 'parent'), { initialBranch: 'main' });
    for (const [name, path] of [
      ['lib.core', 'vendor/core'],
      ['plain', 'plain'],
      ['paren', 'p (x)'],
    ] as const) {
      const added = await tg.raw(parent, [
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        '-q',
        '--name',
        name,
        '-b',
        'main',
        join(base, 'sub'),
        path,
      ]);
      expect(added.exitCode, added.stderr).toBe(0);
    }
    const list = await tg.submoduleList(parent);
    const commit = (await tg.raw(sub, ['rev-parse', 'HEAD'])).stdout.trim();
    expect(list).toEqual([
      { state: 'current', commit, pathAndDescribe: 'p (x) (heads/main)' },
      { state: 'current', commit, pathAndDescribe: 'plain (heads/main)' },
      { state: 'current', commit, pathAndDescribe: 'vendor/core (heads/main)' },
    ]);
    // A deinitialised submodule is listed without a describe part.
    const deinit = await tg.raw(parent, ['submodule', 'deinit', '-q', '-f', '--', 'p (x)']);
    expect(deinit.exitCode, deinit.stderr).toBe(0);
    const [paren] = await tg.submoduleList(parent);
    expect(paren).toEqual({ state: 'uninitialized', commit, pathAndDescribe: 'p (x)' });
  });

  it('lists what git submodule status prints from a subdirectory and without .gitmodules', async () => {
    const sub = await tg.init(git, join(base, 'sub-where'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const parent = await tg.init(git, join(base, 'parent-where'), { initialBranch: 'main' });
    await tg.raw(parent, ['commit', '--allow-empty', '-m', 'root']);
    await mkdir(join(base, 'parent-where', 'pkg'));
    const pkg = await tg.openRepo(git, join(base, 'parent-where', 'pkg'));
    // No submodules and no .gitmodules: Git prints nothing and exits 0.
    expect(await tg.submoduleList(parent)).toEqual([]);
    expect(await tg.submoduleList(pkg)).toEqual([]);

    for (const path of ['top', 'pkg/inner']) {
      const added = await tg.raw(parent, [
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        '-q',
        join(base, 'sub-where'),
        path,
      ]);
      expect(added.exitCode, added.stderr).toBe(0);
    }
    await tg.raw(parent, ['commit', '-q', '-m', 'subs']);
    const commit = (await tg.raw(sub, ['rev-parse', 'HEAD'])).stdout.trim();
    const expectFrom = async (handle: WorktreeRepo, rests: string[]): Promise<void> => {
      const list = await tg.submoduleList(handle);
      expect(list.map((e) => e.pathAndDescribe)).toEqual(await printedRests(handle));
      expect(list).toEqual(
        rests.map((pathAndDescribe) => ({ state: 'current', commit, pathAndDescribe })),
      );
    };
    // From a subdirectory every submodule is listed, in index order, relative to it.
    await expectFrom(pkg, ['inner (heads/main)', '../top (heads/main)']);
    // Without .gitmodules in the working tree Git reads it from the index.
    await rm(join(base, 'parent-where', '.gitmodules'));
    await expectFrom(pkg, ['inner (heads/main)', '../top (heads/main)']);
    // Without it in the index either, Git reads it from HEAD.
    await tg.raw(parent, ['rm', '-q', '--cached', '.gitmodules']);
    await expectFrom(parent, ['pkg/inner (heads/main)', 'top (heads/main)']);
    await expectFrom(pkg, ['inner (heads/main)', '../top (heads/main)']);
    // With no .gitmodules anywhere Git cannot map the gitlinks and fails, and so does the call.
    await tg.raw(parent, ['commit', '-q', '-m', 'remove .gitmodules']);
    const status = await tg.raw(parent, ['submodule', 'status']);
    expect(status.exitCode).not.toBe(0);
    await expect(tg.submoduleList(parent)).rejects.toMatchObject({ kind: 'NonZeroExit' });
  });

  it('lists a conflicted submodule without a commit', async () => {
    const sub = await tg.init(git, join(base, 'sub-conflict'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const head = (await tg.raw(sub, ['rev-parse', 'HEAD'])).stdout.trim();
    const parent = await tg.init(git, join(base, 'parent-conflict'), { initialBranch: 'main' });
    const added = await tg.raw(parent, [
      '-c',
      'protocol.file.allow=always',
      'submodule',
      'add',
      '-q',
      join(base, 'sub-conflict'),
      'm',
    ]);
    expect(added.exitCode, added.stderr).toBe(0);
    // Replace the gitlink with three unmerged stages, as a conflicting merge leaves it.
    const zero = '0'.repeat(head.length);
    const info = [`0 ${zero}\tm`, ...[1, 2, 3].map((stage) => `160000 ${head} ${stage}\tm`)];
    const staged = spawnSync('git', ['update-index', '--index-info'], {
      cwd: join(base, 'parent-conflict'),
      input: `${info.join('\n')}\n`,
      encoding: 'utf8',
    });
    expect(staged.status, staged.stderr).toBe(0);
    expect(await tg.submoduleList(parent)).toEqual([{ state: 'conflict', pathAndDescribe: 'm' }]);
  });

  it('throws when git submodule status fails instead of listing nothing', async () => {
    const sub = await tg.init(git, join(base, 'sub-unmapped'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const head = (await tg.raw(sub, ['rev-parse', 'HEAD'])).stdout.trim();
    const parent = await tg.init(git, join(base, 'parent-unmapped'), { initialBranch: 'main' });
    // A gitlink with no .gitmodules entry: Git exits 128 with "no submodule mapping found".
    const added = await tg.raw(parent, [
      'update-index',
      '--add',
      '--cacheinfo',
      `160000,${head},lib`,
    ]);
    expect(added.exitCode, added.stderr).toBe(0);
    await expect(tg.submoduleList(parent)).rejects.toMatchObject({ kind: 'NonZeroExit' });
  });

  it('reads the fetch URL of a promisor remote, whose fetch line ends in its filter', async () => {
    const repo = await tg.init(git, join(base, 'promisor'), { initialBranch: 'main' });
    await tg.raw(repo, ['remote', 'add', 'c', 'https://fetch.example.test/c']);
    await tg.raw(repo, ['config', 'remote.c.pushurl', 'https://push.example.test/c']);
    await tg.raw(repo, ['config', 'remote.c.promisor', 'true']);
    await tg.raw(repo, ['config', 'remote.c.partialclonefilter', 'blob:none']);
    const [remote] = await tg.remoteList(repo);
    expect(remote).toMatchObject({
      name: 'c',
      fetchUrl: 'https://fetch.example.test/c',
      pushUrl: 'https://push.example.test/c',
    });
  });

  it('keeps the path and describe part as printed when .gitmodules names a path twice', async () => {
    const sub = await tg.init(git, join(base, 'sub2'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const parent = await tg.init(git, join(base, 'parent2'), { initialBranch: 'main' });
    const url = join(base, 'sub2');
    for (const path of ['a', 'a (heads/main)']) {
      const added = await tg.raw(parent, [
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        '-q',
        url,
        path,
      ]);
      expect(added.exitCode, added.stderr).toBe(0);
    }
    // The rest of each line is kept as Git printed it: "a (heads/main)" is submodule "a" with its
    // describe part, and "a (heads/main) (heads/main)" is the other one.
    const both = await tg.submoduleList(parent);
    expect(both.map((e) => e.pathAndDescribe)).toEqual([
      'a (heads/main)',
      'a (heads/main) (heads/main)',
    ]);
  });

  it('keeps a describe part with parentheses for a path .gitmodules does not name', async () => {
    const sub = await tg.init(git, join(base, 'sub3'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    await tg.raw(sub, ['tag', '-a', '-m', 'rc', 'v1(rc)']);
    const parent = await tg.init(git, join(base, 'parent3'), { initialBranch: 'main' });
    const added = await tg.raw(parent, [
      '-c',
      'protocol.file.allow=always',
      'submodule',
      'add',
      '-q',
      join(base, 'sub3'),
      'sub',
    ]);
    expect(added.exitCode, added.stderr).toBe(0);
    for (const path of [' (x)', 'x (y)']) {
      const more = await tg.raw(parent, [
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        '-q',
        join(base, 'sub3'),
        path,
      ]);
      expect(more.exitCode, more.stderr).toBe(0);
    }
    await tg.raw(parent, ['commit', '-q', '-m', 'add']);
    // Git still reads .gitmodules from the index, as in a sparse checkout.
    await rm(join(base, 'parent3', '.gitmodules'));
    const list = await tg.submoduleList(parent);
    expect(list.map((e) => e.pathAndDescribe)).toEqual(await printedRests(parent));
    expect(list.map((e) => e.pathAndDescribe)).toEqual([
      ' (x) (v1(rc))',
      'sub (v1(rc))',
      'x (y) (v1(rc))',
    ]);
  });

  it('keeps a describe part with spaces and parentheses as printed', async () => {
    const sub = await tg.init(git, join(base, 'sub5'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const parent = await tg.init(git, join(base, 'parent5'), { initialBranch: 'main' });
    for (const path of ['lib', 'x (y)']) {
      const added = await tg.raw(parent, [
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        '-q',
        join(base, 'sub5'),
        path,
      ]);
      expect(added.exitCode, added.stderr).toBe(0);
    }
    // `git describe` prints the name in the tag object, which may hold spaces and " (".
    const lib = await tg.openRepo(git, join(base, 'parent5', 'lib'));
    const head = (await tg.raw(lib, ['rev-parse', 'HEAD'])).stdout.trim();
    const tagObject = `object ${head}\ntype commit\ntag rel (1\ntagger T <t@example.test> 0 +0000\n\nm\n`;
    await writeFile(join(base, 'tag-object'), tagObject);
    const written = await tg.raw(lib, [
      'hash-object',
      '-t',
      'tag',
      '-w',
      '--literally',
      join(base, 'tag-object'),
    ]);
    expect(written.exitCode, written.stderr).toBe(0);
    await tg.raw(lib, ['update-ref', 'refs/tags/v1', written.stdout.trim()]);
    const status = await tg.raw(parent, ['submodule', 'status']);
    expect(status.stdout).toContain(' lib (rel (1');
    const list = await tg.submoduleList(parent);
    expect(list.map((e) => e.pathAndDescribe)).toEqual(await printedRests(parent));
    expect(list[0]?.pathAndDescribe).toMatch(/^lib \(rel \(1/);
    // A handle on a subdirectory lists every submodule, relative to that directory.
    await mkdir(join(base, 'parent5', 'pkg'));
    const pkg = await tg.openRepo(git, join(base, 'parent5', 'pkg'));
    const fromPkg = (await tg.submoduleList(pkg)).map((e) => e.pathAndDescribe);
    expect(fromPkg).toEqual(await printedRests(pkg));
    expect(fromPkg.map((rest) => rest.slice(0, 3))).toEqual(['../', '../']);
    const literal = await tg.openRepo(
      { ...git, env: { ...env, GIT_LITERAL_PATHSPECS: '1' } },
      join(base, 'parent5'),
    );
    expect((await tg.submoduleList(literal)).map((e) => e.pathAndDescribe)).toEqual(
      await printedRests(parent),
    );
  });
});
