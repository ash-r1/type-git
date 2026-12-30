/**
 * Results that read the same whatever names share a short form and whichever directory the
 * repository handle was opened at: branchList() and branchCurrent() return a branch's own name
 * when a tag or a remote-tracking branch has the same short name, and diff() / hasDiff() / show() see the
 * whole working tree from a subdirectory handle even with diff.relative=true.
 */

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';

const DETACHED_RECORD = /^\(HEAD detached at [0-9a-f]+\)$/;

const env = {
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};

describe('names and paths read independently of short forms and the handle directory', () => {
  let base: string;
  let home: string;
  let git: GitContext;

  const sh = (cwd: string, ...args: string[]): string =>
    execFileSync('git', args, { cwd, env: { ...process.env, ...env, HOME: home } }).toString();

  // `init -b` arrived in Git 2.28; the legacy job runs Git 2.25.
  const initRepo = (cwd: string, branch: string): void => {
    sh(cwd, 'init', '-q');
    sh(cwd, 'symbolic-ref', 'HEAD', `refs/heads/${branch}`);
  };

  beforeAll(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-output-reading-')));
    home = join(base, 'home');
    await mkdir(home);
    git = { runtime: createNodeAdapters(), home, env };
  }, 60_000);

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('returns branch and upstream names without the heads/ or remotes/ disambiguation', async () => {
    const origin = join(base, 'origin');
    await mkdir(origin);
    initRepo(origin, 'main');
    sh(origin, 'commit', '-q', '--allow-empty', '-m', 'initial');
    sh(origin, 'branch', 'feature');
    const work = join(base, 'clone');
    sh(base, 'clone', '-q', origin, work);
    // A tag with the name of a local branch: `--short` would print `heads/feature`.
    sh(work, 'switch', '-q', 'feature');
    sh(work, 'tag', 'feature');
    // A local branch with the name of a remote-tracking branch: `:short` would print
    // `heads/origin/main` and `remotes/origin/main`.
    sh(work, 'branch', '--track', 'origin/main', 'refs/remotes/origin/main');
    const repo = await tg.openRepo(git, work);

    expect(await tg.branchCurrent(repo)).toBe('feature');
    const local = await tg.branchList(repo);
    expect(local.map((b) => [b.name, b.upstream, b.current])).toEqual([
      ['feature', 'origin/feature', true],
      ['main', 'origin/main', false],
      ['origin/main', 'origin/main', false],
    ]);
    // `ref` tells the local `origin/main` from the remote-tracking one.
    const all = await tg.branchList(repo, { all: true });
    expect(all.filter((b) => b.name === 'origin/main').map((b) => b.ref)).toEqual([
      'refs/heads/origin/main',
      'refs/remotes/origin/main',
    ]);
    // `refs/remotes/origin/HEAD` is `origin/HEAD`, not the remote's name alone.
    const remote = await tg.branchList(repo, { remotes: true });
    expect(remote.map((b) => b.name)).toEqual(['origin/HEAD', 'origin/feature', 'origin/main']);

    // An upstream that is a local branch, with a tag of the same name.
    sh(work, 'branch', '--track', 'local-up', 'main');
    sh(work, 'tag', 'main', 'origin/main');
    const localUp = (await tg.branchList(repo)).find((b) => b.name === 'local-up');
    expect(localUp?.upstream).toBe('main');
    expect(localUp?.gone).toBe(false);

    sh(work, 'switch', '-q', '--detach');
    expect(await tg.branchCurrent(repo)).toBeNull();
    const detached = (await tg.branchList(repo)).find((b) => b.current);
    expect(detached?.name).toMatch(DETACHED_RECORD);
    expect(detached && 'ref' in detached).toBe(false);
    // commitEx() reports a detached HEAD as branchCurrent() does.
    expect((await tg.commitEx(repo, { message: 'detached', allowEmpty: true })).branch).toBeNull();
  });

  it('returns the bare repository among the worktrees only with includeBare', async () => {
    const source = join(base, 'bare-source');
    await mkdir(source);
    initRepo(source, 'main');
    sh(source, 'commit', '-q', '--allow-empty', '-m', 'initial');
    const bareDir = join(base, 'listed.git');
    sh(base, 'clone', '-q', '--bare', source, bareDir);
    const linked = join(base, 'linked');
    sh(bareDir, 'worktree', 'add', '-q', linked, 'main');
    const bare = await tg.openBareRepo(git, bareDir);

    // Git on Windows prints the paths with forward slashes.
    const slashes = (path: string): string => path.replace(/\\/g, '/');
    const plain = await tg.worktreeList(bare);
    expect(plain.map((w) => slashes(w.path))).toEqual([slashes(linked)]);
    const all = await tg.worktreeList(bare, { includeBare: true });
    expect(all[0] && { ...all[0], path: slashes(all[0].path) }).toEqual({
      path: slashes(bareDir),
      bare: true,
    });
    expect(all.slice(1)).toEqual(plain);
    const worktrees = all.filter((entry): entry is tg.Worktree => !('bare' in entry));
    expect(worktrees.map((w) => w.head)).toEqual(plain.map((w) => w.head));
  });

  it('lists every push URL of a remote', async () => {
    const work = join(base, 'remotes');
    await mkdir(work);
    initRepo(work, 'main');
    sh(work, 'remote', 'add', 'urls', 'https://example.test/1.git');
    sh(work, 'remote', 'set-url', '--add', 'urls', 'https://example.test/2.git');
    sh(work, 'remote', 'add', 'push', 'https://example.test/fetch.git');
    sh(work, 'config', 'remote.push.pushurl', 'https://example.test/p1.git');
    sh(work, 'config', '--add', 'remote.push.pushurl', 'https://example.test/p2.git');
    const repo = await tg.openRepo(git, work);
    expect(await tg.remoteList(repo)).toEqual([
      {
        name: 'push',
        fetchUrl: 'https://example.test/fetch.git',
        pushUrl: 'https://example.test/p2.git',
        pushUrls: ['https://example.test/p1.git', 'https://example.test/p2.git'],
      },
      {
        name: 'urls',
        fetchUrl: 'https://example.test/1.git',
        pushUrl: 'https://example.test/2.git',
        pushUrls: ['https://example.test/1.git', 'https://example.test/2.git'],
      },
    ]);
  });

  it('reads ahead/behind with aheadBehind: false only while the branch matches its upstream', async () => {
    const upstream = join(base, 'ab-upstream');
    await mkdir(upstream);
    initRepo(upstream, 'main');
    sh(upstream, 'commit', '-q', '--allow-empty', '-m', 'initial');
    const work = join(base, 'ab-work');
    sh(base, 'clone', '-q', upstream, work);
    const repo = await tg.openRepo(git, work);
    // Git prints `# branch.ab +0 -0` when they match and `# branch.ab +? -?` when they differ.
    expect(await tg.status(repo, { aheadBehind: false })).toMatchObject({ ahead: 0, behind: 0 });
    sh(work, 'commit', '-q', '--allow-empty', '-m', 'local');
    const differs = await tg.status(repo, { aheadBehind: false });
    expect(differs.upstream).toBe('origin/main');
    expect('ahead' in differs || 'behind' in differs).toBe(false);
    expect(differs.aheadBehindUnknown).toBe(true);
    sh(work, 'reset', '-q', '--hard', 'origin/main');
    expect(await tg.status(repo, { aheadBehind: false })).not.toHaveProperty('aheadBehindUnknown');
  });

  it('reads the dissimilarity Git scores a rewritten file with', async () => {
    const work = join(base, 'rewrite');
    await mkdir(work);
    initRepo(work, 'main');
    const lines = (from: number): string =>
      Array.from({ length: 200 }, (_, i) => `${from + i}`).join('\n');
    await writeFile(join(work, 'f.txt'), `${lines(0)}\n`);
    sh(work, 'add', 'f.txt');
    sh(work, 'commit', '-q', '-m', 'one');
    await writeFile(join(work, 'f.txt'), `${lines(1000)}\n`);
    sh(work, 'commit', '-q', '-a', '-m', 'two');
    const repo = await tg.openRepo(git, work);
    // `git diff --name-status -B` prints `M100\tf.txt`.
    expect(await tg.diff(repo, 'HEAD~1', { nameStatus: true, detectRewrites: true })).toEqual({
      files: [{ status: 'M', path: 'f.txt', dissimilarity: 100 }],
    });
    expect(await tg.diff(repo, 'HEAD~1', { nameStatus: true })).toEqual({
      files: [{ status: 'M', path: 'f.txt' }],
    });
  });

  it('lists a remote without a URL and does not take its push URL as the fetch URL', async () => {
    const work = join(base, 'remotes-without-url');
    await mkdir(work);
    initRepo(work, 'main');
    sh(work, 'config', 'remote.nourl.fetch', '+refs/heads/*:refs/remotes/nourl/*');
    sh(work, 'config', 'remote.pushonly.pushurl', 'https://example.test/push.git');
    sh(work, 'config', '--add', 'remote.pushonly.pushurl', 'https://example.test/push2.git');
    sh(work, 'config', 'remote.vcsonly.vcs', 'none');
    sh(work, 'remote', 'add', 'withurl', 'https://example.test/fetch.git');
    const repo = await tg.openRepo(git, work);
    // `git remote -v` prints `nourl\t` and `pushonly\t` in place of their fetch lines.
    expect(await tg.remoteList(repo)).toEqual([
      { name: 'nourl', fetchUrl: '', pushUrl: '', pushUrls: [] },
      {
        name: 'pushonly',
        fetchUrl: '',
        pushUrl: 'https://example.test/push2.git',
        pushUrls: ['https://example.test/push.git', 'https://example.test/push2.git'],
      },
      { name: 'vcsonly', fetchUrl: '', pushUrl: '', pushUrls: [] },
      {
        name: 'withurl',
        fetchUrl: 'https://example.test/fetch.git',
        pushUrl: 'https://example.test/fetch.git',
        pushUrls: ['https://example.test/fetch.git'],
      },
    ]);
  });

  it('reads the commitEx() subject and branch back as written', async () => {
    const work = join(base, 'summary');
    await mkdir(work);
    initRepo(work, 'topic');
    sh(work, 'commit', '-q', '--allow-empty', '-m', 'initial');
    sh(work, 'tag', 'topic');
    // Latin-1 can spell the subject, so Git would print it in Latin-1 without --encoding.
    sh(work, 'config', 'i18n.logOutputEncoding', 'ISO-8859-1');
    const repo = await tg.openRepo(git, work);
    // An unborn branch.
    sh(work, 'symbolic-ref', 'HEAD', 'refs/heads/topic2');
    expect(await tg.branchCurrent(repo)).toBe('topic2');
    sh(work, 'symbolic-ref', 'HEAD', 'refs/heads/topic');
    const result = await tg.commitEx(repo, {
      message: '  café',
      allowEmpty: true,
      cleanup: 'verbatim',
    });
    expect(result.summary).toBe('  café');
    expect(result.branch).toBe('topic');
  });

  it('keeps the whitespace a tagShow() message starts and ends with', async () => {
    const work = join(base, 'tag-message');
    await mkdir(work);
    initRepo(work, 'main');
    sh(work, 'commit', '-q', '--allow-empty', '-m', 'initial');
    sh(work, 'tag', '-a', '--cleanup=verbatim', '-m', '  indented\n\nbody  ', 'v1');
    const repo = await tg.openRepo(git, work);
    expect((await tg.tagShow(repo, 'v1'))?.message).toBe('  indented\n\nbody  ');
  });

  it('reads the whole working tree from a subdirectory handle with diff.relative=true', async () => {
    const work = join(base, 'relative');
    await mkdir(join(work, 'sub'), { recursive: true });
    initRepo(work, 'main');
    await writeFile(join(work, 'top.txt'), 'top\n');
    await writeFile(join(work, 'sub', 'inner.txt'), 'inner\n');
    sh(work, 'add', '.');
    sh(work, 'commit', '-q', '-m', 'initial');
    sh(work, 'config', 'diff.relative', 'true');
    const repo = await tg.openRepo(git, join(work, 'sub'));

    await writeFile(join(work, 'top.txt'), 'changed\n');
    expect(await tg.hasDiff(repo)).toBe(true);
    expect(await tg.diff(repo, undefined, { nameOnly: true })).toEqual(['top.txt']);
    await writeFile(join(work, 'sub', 'inner.txt'), 'changed\n');
    expect(await tg.diff(repo, 'HEAD', { nameStatus: true })).toEqual({
      files: [
        { status: 'M', path: 'sub/inner.txt' },
        { status: 'M', path: 'top.txt' },
      ],
    });
    const { raw } = await tg.diff(repo, 'HEAD', { stat: true });
    expect(raw).toContain('top.txt');
    // `paths` are still pathspecs read from the handle's directory.
    expect(await tg.diff(repo, undefined, { nameOnly: true, paths: ['inner.txt'] })).toEqual([
      'sub/inner.txt',
    ]);
    expect(await tg.hasDiff(repo, undefined, { paths: ['top.txt'] })).toBe(false);

    sh(work, 'commit', '-q', '-a', '-m', 'both');
    const shown = await tg.show(repo, 'HEAD', { nameOnly: true, format: '' });
    expect(shown.split('\n').filter((line) => line !== '')).toEqual(['sub/inner.txt', 'top.txt']);
  });
});
