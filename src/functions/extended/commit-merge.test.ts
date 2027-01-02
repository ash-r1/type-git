/**
 * Real-Git tests for the plain commit()/merge() (Git once, its output as printed) and their
 * Ex versions (the outcome read back).
 */

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { initRepo } from '../../../test/support/init-repo.js';
import { createNodeAdapters } from '../../adapters/node/index.js';
import type { GitContext } from '../../core/context.js';
import type { WorktreeRepo } from '../../core/repo.js';
import { GitArgumentError, GitError } from '../../core/types.js';
import { branchCreate, branchSetUpstream } from '../branch.js';
import { commit } from '../commit.js';
import { openRepo } from '../git/open.js';
import { merge } from '../merge.js';
import { raw } from '../repository.js';
import { commitEx } from './commit.js';
import { mergeEx } from './merge.js';

/** `git merge --autostash` and `merge.autostash` arrived in Git 2.27. */
const MERGE_AUTOSTASH = (() => {
  const [major = 0, minor = 0] = (execFileSync('git', ['--version']).toString().match(/\d+/g) ?? [])
    .slice(0, 2)
    .map(Number);
  return major > 2 || (major === 2 && minor >= 27);
})();

describe('plain commit and merge, and their Ex versions', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let count = 0;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  /** Git commands a call ran, read from GIT_TRACE (not the automatic maintenance Git starts). */
  async function traced(call: (handle: WorktreeRepo) => Promise<unknown>): Promise<string[]> {
    const trace = join(tempDir, `trace-${count}`);
    const handle = (await openRepo(
      { ...git, env: { ...git.env, GIT_TRACE: trace } },
      repo.workdir,
    )) as WorktreeRepo;
    await writeFile(trace, '');
    await call(handle);
    return (await readFile(trace, 'utf8'))
      .split('\n')
      .filter((line) => /trace: built-in: git /.test(line))
      .filter((line) => !/trace: built-in: git (maintenance|gc) /.test(line));
  }

  beforeEach(async () => {
    tempDir ??= await mkdtemp(join(tmpdir(), 'type-git-commit-merge-'));
    git = {
      runtime: createNodeAdapters(),
      home: tempDir,
      env: {
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'A',
        GIT_AUTHOR_EMAIL: 'a@example.com',
        GIT_COMMITTER_NAME: 'A',
        GIT_COMMITTER_EMAIL: 'a@example.com',
      },
    };
    count++;
    repo = (await initRepo(git, join(tempDir, `repo-${count}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'f'), 'base\n');
    await run(['add', 'f']);
    await run(['commit', '-q', '-m', 'base']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('commit runs Git once and returns what it printed', async () => {
    await writeFile(join(repo.workdir, 'f'), 'changed\n');
    await run(['add', 'f']);
    const commands = await traced(async (handle) => {
      const output = await commit(handle, { message: 'change f' });
      expect(output).toEqual({ raw: expect.stringContaining('change f') });
    });
    expect(commands).toHaveLength(1);
    expect(commands[0]).toContain('commit');
  });

  it('commitEx reads the new commit back', async () => {
    await writeFile(join(repo.workdir, 'f'), 'one\ntwo\n');
    await run(['add', 'f']);
    expect(await commitEx(repo, { message: 'two lines' })).toEqual({
      hash: await run(['rev-parse', 'HEAD']),
      branch: 'main',
      summary: 'two lines',
      filesChanged: 1,
      insertions: 2,
      deletions: 1,
    });
  });

  it('commitEx counts a merge commit against its first parent', async () => {
    await run(['switch', '-q', '-c', 'side']);
    await writeFile(join(repo.workdir, 'f'), 'base\nside\n');
    await writeFile(join(repo.workdir, 'side'), 'one\ntwo\n');
    await run(['add', '.']);
    await run(['commit', '-q', '-m', 'side']);
    await run(['switch', '-q', 'main']);
    await writeFile(join(repo.workdir, 'main'), 'm\n');
    await run(['add', 'main']);
    await run(['commit', '-q', '-m', 'main']);
    await run(['merge', '-q', '--no-ff', '--no-commit', 'side']);
    // What the merge brings into main: f (+1) and side (+2), not main's own file.
    expect(await commitEx(repo, { message: 'merge side' })).toMatchObject({
      summary: 'merge side',
      filesChanged: 2,
      insertions: 3,
      deletions: 0,
    });
  });

  it('commitEx counts a merge that brings nothing into the branch as no change', async () => {
    await run(['switch', '-q', '-c', 'side']);
    await writeFile(join(repo.workdir, 'side'), 'one\n');
    await run(['add', 'side']);
    await run(['commit', '-q', '-m', 'side']);
    await run(['switch', '-q', 'main']);
    await run(['merge', '-q', '-s', 'ours', '--no-commit', 'side']);
    // The diff against the second parent (side removed) is not counted.
    expect(await commitEx(repo, { message: 'merge ours' })).toMatchObject({
      filesChanged: 0,
      insertions: 0,
      deletions: 0,
    });
  });

  it('commitEx counts a root commit', async () => {
    await run(['switch', '-q', '--orphan', 'fresh']);
    await writeFile(join(repo.workdir, 'root'), 'r\n');
    await run(['add', 'root']);
    expect(await commitEx(repo, { message: 'root' })).toMatchObject({
      branch: 'fresh',
      filesChanged: 1,
      insertions: 1,
      deletions: 0,
    });
  });

  it('commitEx counts an empty commit as no change', async () => {
    expect(await commitEx(repo, { message: 'empty', allowEmpty: true })).toMatchObject({
      filesChanged: 0,
      insertions: 0,
      deletions: 0,
    });
  });

  it('merge runs Git once; a conflict throws with category conflict', async () => {
    await run(['checkout', '-q', '-b', 'topic']);
    await writeFile(join(repo.workdir, 'f'), 'topic\n');
    await run(['commit', '-q', '-am', 'topic']);
    await run(['checkout', '-q', 'main']);
    const commands = await traced(async (handle) => {
      const output = await merge(handle, 'topic');
      expect(output.raw).toContain('Fast-forward');
    });
    expect(commands).toHaveLength(1);

    await run(['reset', '-q', '--hard', 'HEAD~1']);
    await writeFile(join(repo.workdir, 'f'), 'main\n');
    await run(['commit', '-q', '-am', 'main']);
    const error = await merge(repo, 'topic').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect(error).toMatchObject({ kind: 'NonZeroExit', category: 'conflict' });
    expect((error as GitError).context.stdout).toContain('CONFLICT');

    await writeFile(join(repo.workdir, 'f'), 'resolved\n');
    await run(['add', 'f']);
    const resume = await traced((handle) => merge(handle, { continue: true }));
    expect(resume).toHaveLength(1);
    expect(await run(['rev-list', '--parents', '-n', '1', 'HEAD'])).toMatch(/^\S+ \S+ \S+$/);
  });

  it('mergeEx reports conflicts as a result', async () => {
    await run(['checkout', '-q', '-b', 'topic']);
    await writeFile(join(repo.workdir, 'f'), 'topic\n');
    await run(['commit', '-q', '-am', 'topic']);
    await run(['checkout', '-q', 'main']);
    await writeFile(join(repo.workdir, 'f'), 'main\n');
    await run(['commit', '-q', '-am', 'main']);
    expect(await mergeEx(repo, 'topic')).toEqual({ success: false, conflicts: ['f'] });
    expect(await mergeEx(repo, { abort: true })).toEqual({ success: true });
  });

  it('mergeEx tells a fast-forward by the commits, not by the output', async () => {
    await run(['checkout', '-q', '-b', 'topic']);
    await writeFile(join(repo.workdir, 'Fast-forward.txt'), 'x\n');
    await run(['add', '.']);
    await run(['commit', '-q', '-m', 'topic']);
    await run(['checkout', '-q', 'main']);
    // quiet: Git prints nothing, and it is still a fast-forward.
    const ff = await mergeEx(repo, 'topic', { quiet: true });
    expect(ff).toEqual({
      success: true,
      hash: await run(['rev-parse', 'topic']),
      fastForward: true,
    });

    // A merge commit whose diffstat names "Fast-forward.txt" is not a fast-forward.
    await run(['reset', '-q', '--hard', 'HEAD~1']);
    await writeFile(join(repo.workdir, 'g'), 'main\n');
    await run(['add', 'g']);
    await run(['commit', '-q', '-m', 'main']);
    const merged = await mergeEx(repo, 'topic', { message: 'merge topic' });
    expect(merged).toMatchObject({ success: true, fastForward: false });

    // Already up to date is not a fast-forward either.
    expect(await mergeEx(repo, 'topic')).toMatchObject({ success: true, fastForward: false });
  });

  it('a resolve-strategy conflict throws with category conflict; mergeEx reports it', async () => {
    await run(['checkout', '-q', '-b', 'topic']);
    await writeFile(join(repo.workdir, 'f'), 'topic\n');
    await run(['commit', '-q', '-am', 'topic']);
    await run(['checkout', '-q', 'main']);
    await writeFile(join(repo.workdir, 'f'), 'main\n');
    await run(['commit', '-q', '-am', 'main']);
    const error = await merge(repo, 'topic', { strategy: 'resolve' }).catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: 'NonZeroExit', category: 'conflict' });
    await run(['merge', '--abort']);
    expect(await mergeEx(repo, 'topic', { strategy: 'resolve' })).toEqual({
      success: false,
      conflicts: ['f'],
    });
  });

  it('mergeEx throws when Git refuses to start the merge over unresolved entries', async () => {
    await run(['checkout', '-q', '-b', 'topic']);
    await writeFile(join(repo.workdir, 'f'), 'topic\n');
    await run(['commit', '-q', '-am', 'topic']);
    await run(['checkout', '-q', 'main']);
    await writeFile(join(repo.workdir, 'f'), 'main\n');
    await run(['stash', '-q']);
    await writeFile(join(repo.workdir, 'f'), 'other\n');
    await run(['commit', '-q', '-am', 'other']);
    // The stash conflicts and leaves `UU f` without a merge in progress.
    expect((await raw(repo, ['stash', 'pop', '-q'])).exitCode).not.toBe(0);
    const error = await mergeEx(repo, 'topic').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    // Git's refusal has category `conflict`, like a merge that stopped, and is told apart by
    // isUnresolvedConflict().
    expect(error).toMatchObject({ category: 'conflict' });
    expect((error as GitError).isUnresolvedConflict()).toBe(true);
  });

  it.skipIf(!MERGE_AUTOSTASH)(
    'mergeEx reports the paths a conflicting autostash left behind',
    async () => {
      await writeFile(join(repo.workdir, 'g'), 'g\n');
      await run(['add', 'g']);
      await run(['commit', '-q', '-m', 'g']);
      await run(['checkout', '-q', '-b', 'topic']);
      await writeFile(join(repo.workdir, 'f'), 'topic\n');
      await run(['commit', '-q', '-am', 'topic']);
      await run(['checkout', '-q', 'main']);
      await writeFile(join(repo.workdir, 'f'), 'local\n');
      await writeFile(join(repo.workdir, 'g'), 'local\n');
      const topic = await run(['rev-parse', 'topic']);
      // Git exits 0 and keeps the stash; the merge itself is done.
      expect(await mergeEx(repo, 'topic', { autostash: true })).toEqual({
        success: true,
        hash: topic,
        fastForward: true,
        autostashConflicts: ['f'],
      });
      expect(await run(['stash', 'list'])).toMatch(/autostash/);

      // The config setting has the same effect, and a clean re-apply reports nothing.
      await run(['reset', '-q', '--hard', 'main@{1}']);
      await run(['stash', 'drop', '-q']);
      await run(['config', 'merge.autostash', 'true']);
      await writeFile(join(repo.workdir, 'g'), 'local\n');
      expect(await mergeEx(repo, 'topic')).toEqual({
        success: true,
        hash: topic,
        fastForward: true,
      });
      expect(await readFile(join(repo.workdir, 'g'), 'utf8')).toBe('local\n');
    },
  );

  it.skipIf(!MERGE_AUTOSTASH)(
    'mergeEx reports autostash conflicts outside a subdirectory handle with diff.relative',
    async () => {
      await run(['checkout', '-q', '-b', 'topic']);
      await writeFile(join(repo.workdir, 'f'), 'topic\n');
      await run(['commit', '-q', '-am', 'topic']);
      await run(['checkout', '-q', 'main']);
      await run(['config', 'diff.relative', 'true']);
      await writeFile(join(repo.workdir, 'f'), 'local\n');
      await mkdir(join(repo.workdir, 'sub'));
      const sub = (await openRepo(git, join(repo.workdir, 'sub'))) as WorktreeRepo;
      expect(await mergeEx(sub, 'topic', { autostash: true })).toMatchObject({
        success: true,
        autostashConflicts: ['f'],
      });
    },
  );

  it.skipIf(!MERGE_AUTOSTASH)(
    'mergeEx continue reports the paths the deferred autostash left behind',
    async () => {
      await run(['checkout', '-q', '-b', 'topic']);
      await writeFile(join(repo.workdir, 'f'), 'topic\n');
      await run(['commit', '-q', '-am', 'topic']);
      await run(['checkout', '-q', 'main']);
      await writeFile(join(repo.workdir, 'g'), 'g\n');
      await run(['add', 'g']);
      await run(['commit', '-q', '-m', 'g']);
      await writeFile(join(repo.workdir, 'f'), 'local\n');
      // noCommit keeps the stash until the merge is concluded.
      expect(
        await mergeEx(repo, 'topic', { noCommit: true, ff: 'no', autostash: true }),
      ).toMatchObject({ success: true });
      const done = await mergeEx(repo, { continue: true });
      expect(done).toEqual({
        success: true,
        hash: await run(['rev-parse', 'HEAD']),
        autostashConflicts: ['f'],
      });
    },
  );

  it('mergeEx reads "-" as the previously checked-out branch', async () => {
    await run(['checkout', '-q', '-b', 'feature']);
    await writeFile(join(repo.workdir, 'f'), 'feature\n');
    await run(['commit', '-q', '-am', 'feature']);
    const feature = await run(['rev-parse', 'HEAD']);
    await run(['checkout', '-q', 'main']);
    expect(await mergeEx(repo, '-')).toEqual({
      success: true,
      hash: feature,
      fastForward: true,
    });
  });

  it('mergeEx reads the merged commit before the merge moves HEAD@{1}', async () => {
    await writeFile(join(repo.workdir, 'f'), 'next\n');
    await run(['commit', '-q', '-am', 'next']);
    const next = await run(['rev-parse', 'HEAD']);
    await run(['reset', '-q', '--hard', 'HEAD~1']);
    expect(await mergeEx(repo, 'HEAD@{1}')).toEqual({
      success: true,
      hash: next,
      fastForward: true,
    });
  });

  it('branchSetUpstream sets the upstream; branchCreate refuses the removed setUpstreamTo', async () => {
    await branchCreate(repo, 'topic');
    await branchSetUpstream(repo, 'topic', 'main');
    expect(await run(['rev-parse', '--abbrev-ref', 'topic@{upstream}'])).toBe('main');
    await expect(
      branchCreate(repo, 'other', { setUpstreamTo: 'main' } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(await run(['branch', '--list', 'other'])).toBe('');
  });
});
