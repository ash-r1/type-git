/**
 * `diff({ mergeBase: true })` against a real Git: Git accepts `--merge-base` only with a revision
 * or `--cached` (`git diff --merge-base` alone prints usage and exits 129).
 */
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { DiffOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { createGit } from './git-impl.js';

// `--merge-base` was added in Git 2.30; the legacy Git job (2.25) only checks the refusals.
const USE_LEGACY_VERSION = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';

describe('diff mergeBase', () => {
  let root: string;
  let repo: WorktreeRepo;
  const run = (...args: string[]) =>
    spawnSync('git', ['-C', join(root, 'work'), ...args], { encoding: 'utf8' });

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-merge-base-'));
    const git = await createGit({
      adapters: createNodeAdapters(),
      home: root,
      useLegacyVersion: USE_LEGACY_VERSION,
    });
    const opened = await git.init(join(root, 'work'), { initialBranch: 'main' });
    if (!('workdir' in opened)) {
      throw new Error('expected a worktree');
    }
    repo = opened;
    await repo.config.set('user.name', 'Merge base');
    await repo.config.set('user.email', 'mb@example.com');
    await writeFile(join(repo.workdir, 'a.txt'), 'base\n');
    await repo.add(['a.txt']);
    await repo.commit({ message: 'base' });
    await repo.branch.create('side');
    await writeFile(join(repo.workdir, 'a.txt'), 'main\n');
    await repo.add(['a.txt']);
    await repo.commit({ message: 'main' });
    await writeFile(join(repo.workdir, 'b.txt'), 'staged\n');
    await repo.add(['b.txt']);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it.skipIf(USE_LEGACY_VERSION)(
    'Git itself rejects --merge-base without a revision or --cached',
    () => {
      expect(run('diff', '--merge-base').status).toBe(129);
      expect(run('diff', '--merge-base', '--', 'a.txt').status).toBe(129);
      expect(run('diff', '--merge-base', '--cached').status).toBe(0);
      expect(run('diff', '--merge-base', 'side').status).toBe(0);
    },
  );

  it('refuses mergeBase alone before running Git', async () => {
    // @ts-expect-error Git rejects --merge-base without a revision or --cached.
    await expect(repo.diff(undefined, { mergeBase: true })).rejects.toThrow(GitArgumentError);
    const target = process.env.TYPE_GIT_NO_SUCH_VARIABLE;
    // @ts-expect-error A target that may be undefined needs staged as well.
    await expect(repo.diff(target, { mergeBase: true, nameOnly: true })).rejects.toThrow(
      GitArgumentError,
    );
    // A mergeBase only known at run time compiles, and is refused at run time.
    const options: DiffOpts = { mergeBase: target === undefined };
    await expect(repo.diff(target, options)).rejects.toThrow(GitArgumentError);
    // So are paths: Git also prints usage for `git diff --merge-base -- a.txt`.
    // @ts-expect-error mergeBase needs a target or staged.
    await expect(repo.diff(undefined, { mergeBase: true, paths: ['a.txt'] })).rejects.toThrow(
      GitArgumentError,
    );
  });

  it.skipIf(USE_LEGACY_VERSION)('runs mergeBase with staged and no target', async () => {
    // merge-base(HEAD, HEAD) is HEAD, so this is the staged diff.
    expect(await repo.diff(undefined, { mergeBase: true, staged: true, nameOnly: true })).toEqual([
      'b.txt',
    ]);
  });

  it.skipIf(USE_LEGACY_VERSION)('runs mergeBase with a target revision', async () => {
    // The working tree against the merge base of side and HEAD (the base commit).
    expect(await repo.diff('side', { mergeBase: true, nameOnly: true })).toEqual([
      'a.txt',
      'b.txt',
    ]);
  });

  it('leaves a range target to Git, which rejects it', async () => {
    await expect(repo.diff('side..main', { mergeBase: true })).rejects.toThrow(GitError);
  });
});
