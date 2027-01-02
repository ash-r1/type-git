/**
 * `diff({ mergeBase: true })` against a real Git: Git accepts `--merge-base` only with a revision
 * or `--cached` (`git diff --merge-base` alone prints usage and exits 129).
 */

import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { DiffOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';

// `--merge-base` was added in Git 2.30; the legacy Git job (2.25) only checks the refusals.
// diff --merge-base arrived in Git 2.30.
const USE_LEGACY_VERSION = !gitAtLeast(2, 30);

describe('diff mergeBase', () => {
  let root: string;
  let repo: WorktreeRepo;
  const run = (...args: string[]) =>
    spawnSync('git', ['-C', join(root, 'work'), ...args], { encoding: 'utf8' });

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-merge-base-'));
    const git = {
      runtime: createNodeAdapters(),
      home: root,
    };
    const opened = await initRepo(git, join(root, 'work'), { initialBranch: 'main' });
    if (!('workdir' in opened)) {
      throw new Error('expected a worktree');
    }
    repo = opened;
    await tg.configSet(repo, 'user.name', 'Merge base');
    await tg.configSet(repo, 'user.email', 'mb@example.com');
    await writeFile(join(repo.workdir, 'a.txt'), 'base\n');
    await tg.add(repo, ['a.txt']);
    await tg.commit(repo, { message: 'base' });
    await tg.branchCreate(repo, 'side');
    await writeFile(join(repo.workdir, 'a.txt'), 'main\n');
    await tg.add(repo, ['a.txt']);
    await tg.commit(repo, { message: 'main' });
    await writeFile(join(repo.workdir, 'b.txt'), 'staged\n');
    await tg.add(repo, ['b.txt']);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it.skipIf(USE_LEGACY_VERSION)(
    'Git itself rejects --merge-base without a revision or --cached',
    () => {
      // Git before 2.43 also refuses them, but with exit code 255 (die) instead of 129 (usage).
      const refused = gitAtLeast(2, 43) ? 129 : 255;
      expect(run('diff', '--merge-base').status).toBe(refused);
      expect(run('diff', '--merge-base', '--', 'a.txt').status).toBe(refused);
      expect(run('diff', '--merge-base', '--cached').status).toBe(0);
      expect(run('diff', '--merge-base', 'side').status).toBe(0);
    },
  );

  it('refuses mergeBase alone before running Git', async () => {
    // @ts-expect-error Git rejects --merge-base without a revision or --cached.
    await expect(tg.diff(repo, undefined, { mergeBase: true })).rejects.toThrow(GitArgumentError);
    const target = process.env.TYPE_GIT_NO_SUCH_VARIABLE;
    // @ts-expect-error A target that may be undefined needs staged as well.
    await expect(tg.diff(repo, target, { mergeBase: true, nameOnly: true })).rejects.toThrow(
      GitArgumentError,
    );
    // A mergeBase only known at run time compiles, and is refused at run time.
    const options: DiffOpts = { mergeBase: target === undefined };
    await expect(tg.diff(repo, target, options)).rejects.toThrow(GitArgumentError);
    // So are paths: Git also prints usage for `git diff --merge-base -- a.txt`.
    // @ts-expect-error mergeBase needs a target or staged.
    await expect(tg.diff(repo, undefined, { mergeBase: true, paths: ['a.txt'] })).rejects.toThrow(
      GitArgumentError,
    );
  });

  it.skipIf(USE_LEGACY_VERSION)('runs mergeBase with staged and no target', async () => {
    // merge-base(HEAD, HEAD) is HEAD, so this is the staged diff.
    expect(
      await tg.diff(repo, undefined, { mergeBase: true, staged: true, nameOnly: true }),
    ).toEqual(['b.txt']);
  });

  it.skipIf(USE_LEGACY_VERSION)('runs mergeBase with a target revision', async () => {
    // The working tree against the merge base of side and HEAD (the base commit).
    expect(await tg.diff(repo, 'side', { mergeBase: true, nameOnly: true })).toEqual([
      'a.txt',
      'b.txt',
    ]);
  });

  it('leaves a range target to Git, which rejects it', async () => {
    await expect(tg.diff(repo, 'side..main', { mergeBase: true })).rejects.toThrow(GitError);
  });
});
