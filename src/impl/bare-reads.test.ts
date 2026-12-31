/**
 * Commands that read or update refs and objects only, run on a bare repository: Git needs no work
 * tree for them, so they accept a BareRepo handle. A diff needs a range or the index there.
 */

import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { ExecAdapter } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import type { BareRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { compareVersions } from '../internal/version.js';

const env = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};

describe('bare repository reads and ref updates', () => {
  let base: string;
  let git: GitContext;
  let bare: BareRepo;

  beforeAll(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-bare-reads-')));
    git = { runtime: createNodeAdapters(), env };
    const work = await initRepo(git, join(base, 'work'), { initialBranch: 'main' });
    await writeFile(join(base, 'work', 'a'), 'a\n');
    await tg.add(work, ['a']);
    await tg.commit(work, { message: 'first' });
    await writeFile(join(base, 'work', 'a'), 'a\nb\n');
    await tg.add(work, ['a']);
    await tg.commit(work, { message: 'second' });
    bare = await tg.clone(git, join(base, 'work'), join(base, 'bare.git'), { bare: true });
  }, 60_000);

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('reads history, objects and refs', async () => {
    const commits = await tg.log(bare);
    expect(commits.map((commit) => commit.subject)).toEqual(['second', 'first']);
    expect(await tg.show(bare, 'HEAD:a')).toBe('a\nb\n');
    expect(await tg.revListCount(bare, 'HEAD')).toBe(2);
    expect(await tg.branchCurrent(bare)).toBe('main');
    expect((await tg.branchList(bare)).map((branch) => branch.name)).toEqual(['main']);
    expect(await tg.symbolicRef(bare, 'HEAD')).toBe('refs/heads/main');
  });

  it('answers ref and ancestry questions', async () => {
    expect(await tg.refExists(bare, 'refs/heads/main')).toBe(true);
    expect(await tg.refExists(bare, 'refs/heads/missing')).toBe(false);
    expect(await tg.isAncestor(bare, 'HEAD~1', 'HEAD')).toBe(true);
    expect(await tg.isAncestor(bare, 'HEAD', 'HEAD~1')).toBe(false);
  });

  it('creates, renames and deletes branches and tags', async () => {
    await tg.branchCreate(bare, 'topic', { startPoint: 'HEAD~1' });
    await tg.branchRename(bare, 'topic', 'renamed');
    expect((await tg.branchList(bare)).map((branch) => branch.name).sort()).toEqual([
      'main',
      'renamed',
    ]);
    await tg.branchDeleteEx(bare, 'renamed', { force: true });
    // Git would delete the branch HEAD points to in a bare repository, even with -d.
    await expect(tg.branchDeleteEx(bare, 'main', { force: true })).rejects.toThrow(
      'HEAD points to',
    );
    await expect(tg.branchDeleteEx(bare, 'main')).rejects.toThrow('HEAD points to');
    // "topic@{u}" expands to the upstream; Git deletes HEAD's branch when that is the upstream.
    await tg.branchCreate(bare, 'topic', { startPoint: 'HEAD~1' });
    await tg.branchCreate(bare, 'other', { startPoint: 'HEAD~1' });
    await tg.raw(bare, ['config', 'branch.topic.remote', '.']);
    await tg.raw(bare, ['config', 'branch.topic.merge', 'refs/heads/main']);
    await expect(tg.branchDeleteEx(bare, 'topic@{u}', { force: true })).rejects.toThrow(
      'HEAD points to',
    );
    await tg.raw(bare, ['config', 'branch.topic.merge', 'refs/heads/other']);
    await tg.branchDeleteEx(bare, 'topic@{u}', { force: true });
    expect(await tg.refExists(bare, 'refs/heads/other')).toBe(false);
    // A "@{...}" name that cannot be expanded is refused: its expansion is unknown.
    await expect(tg.branchDeleteEx(bare, 'main@{0}', { force: true })).rejects.toThrow(
      'HEAD points to',
    );
    // A name that is not a branch is left to Git's own "not found" error.
    await expect(tg.branchDeleteEx(bare, 'missing', { force: true })).rejects.not.toThrow(
      'HEAD points to',
    );
    // Without core.ignorecase another case is another branch.
    await tg.raw(bare, ['config', 'core.ignorecase', 'false']);
    await tg.branchCreate(bare, 'Main', { startPoint: 'HEAD~1' });
    await tg.branchDeleteEx(bare, 'Main', { force: true });
    await tg.branchDeleteEx(bare, 'topic', { force: true });
    // Every link of HEAD's symbolic-ref chain is refused: the first, a middle and the last.
    await tg.raw(bare, ['symbolic-ref', 'refs/heads/middle', 'refs/heads/main']);
    await tg.raw(bare, ['symbolic-ref', 'refs/heads/alias', 'refs/heads/middle']);
    await tg.raw(bare, ['symbolic-ref', 'HEAD', 'refs/heads/alias']);
    for (const name of ['alias', 'middle', 'main']) {
      await expect(tg.branchDeleteEx(bare, name, { force: true }), name).rejects.toThrow(
        'HEAD points to',
      );
    }
    await tg.raw(bare, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
    // With HEAD unborn on a missing branch, Git's own "not found" error stands.
    await tg.raw(bare, ['symbolic-ref', 'HEAD', 'refs/heads/ghost']);
    await expect(tg.branchDeleteEx(bare, 'ghost', { force: true })).rejects.not.toThrow(
      'HEAD points to',
    );
    await tg.raw(bare, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
    // An alias of HEAD's branch that HEAD does not go through is deleted on Git 2.39+, which can
    // walk HEAD's chain link by link; older Git refuses it conservatively. Go by the Git that
    // runs: branchDeleteEx probes --no-recurse, whatever TYPE_GIT_USE_LEGACY_VERSION says.
    if (!gitAtLeast(2, 39)) {
      await expect(tg.branchDeleteEx(bare, 'alias', { force: true })).rejects.toThrow(
        'HEAD points to',
      );
      await tg.raw(bare, ['symbolic-ref', '--delete', 'refs/heads/alias']);
    } else {
      await tg.branchDeleteEx(bare, 'alias', { force: true });
    }
    // A name ending in Unicode whitespace is compared as Git prints it, not trimmed.
    await tg.raw(bare, ['update-ref', 'refs/heads/topic\u3000', 'refs/heads/main']);
    await tg.raw(bare, ['update-ref', 'refs/heads/topic', 'refs/heads/main']);
    await tg.raw(bare, ['symbolic-ref', 'HEAD', 'refs/heads/topic\u3000']);
    await expect(tg.branchDeleteEx(bare, 'topic\u3000', { force: true })).rejects.toThrow(
      'HEAD points to',
    );
    await tg.branchDeleteEx(bare, 'topic', { force: true });
    await tg.raw(bare, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
    await tg.branchDeleteEx(bare, 'topic\u3000', { force: true });
    // A branch named "HEAD" that HEAD points to is refused too.
    await tg.raw(bare, ['update-ref', 'refs/heads/HEAD', 'refs/heads/main']);
    await tg.raw(bare, ['symbolic-ref', 'HEAD', 'refs/heads/HEAD']);
    await expect(tg.branchDeleteEx(bare, 'HEAD', { force: true })).rejects.toThrow(
      'HEAD points to',
    );
    await tg.raw(bare, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
    await tg.raw(bare, ['update-ref', '-d', 'refs/heads/HEAD']);
    expect(await tg.refExists(bare, 'refs/heads/main')).toBe(true);
    await tg.raw(bare, ['symbolic-ref', '--delete', 'refs/heads/middle']);
    // Git appends what follows "@{u}" to the expansion: "topic@{u}x" names "mainx".
    await tg.branchCreate(bare, 'topic', { startPoint: 'HEAD~1' });
    await tg.raw(bare, ['config', 'branch.topic.remote', '.']);
    await tg.raw(bare, ['config', 'branch.topic.merge', 'refs/heads/mai']);
    await expect(tg.branchDeleteEx(bare, 'topic@{u}n', { force: true })).rejects.toThrow(
      'HEAD points to',
    );
    await tg.branchDeleteEx(bare, 'topic', { force: true });
    expect(await tg.refExists(bare, 'refs/heads/main')).toBe(true);
    await tg.tagCreate(bare, 'v1', { message: 'release', commit: 'HEAD~1' });
    expect(await tg.tagList(bare)).toContain('v1');
    expect((await tg.tagShow(bare, 'v1'))?.message?.trim()).toBe('release');
    await tg.tagDelete(bare, 'v1');
    // A relative message file is read from the repository directory.
    await writeFile(join(base, 'bare.git', 'message'), 'from the repository directory\n');
    await tg.tagCreate(bare, 'v2', { file: 'message' });
    expect((await tg.tagShow(bare, 'v2'))?.message?.trim()).toBe('from the repository directory');
    expect(await tg.tagList(bare)).not.toContain('v1');
  });

  it('diffs a range or the index, never the missing work tree', async () => {
    const range = await tg.diff(bare, 'HEAD~1..HEAD', { nameOnly: true });
    expect(range).toEqual(['a']);
    expect(await tg.hasDiff(bare, 'HEAD~1..HEAD')).toBe(true);
    expect(await tg.hasDiff(bare, 'HEAD..HEAD')).toBe(false);
    // A bare repository has no index file, so the index is empty against HEAD.
    expect(await tg.diff(bare, undefined, { staged: true, nameOnly: true })).toEqual(['a']);
    const unchecked: string = 'HEAD~1';
    await expect(tg.diff(bare, unchecked)).rejects.toBeInstanceOf(GitArgumentError);
    await expect(tg.hasDiff(bare, unchecked)).rejects.toBeInstanceOf(GitArgumentError);
    await expect(tg.diff(bare, unchecked, { mergeBase: true } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    // Two-commit forms in a string that is not a literal pass the run-time check.
    const dynamicRange: string = 'HEAD^!';
    expect(await tg.diff(bare, dynamicRange, { nameOnly: true })).toEqual(['a']);
    expect(await tg.hasDiff(bare, 'HEAD^-')).toBe(true);
    expect(await tg.hasDiff(bare, 'HEAD~1...HEAD')).toBe(true);
    // `M^@` names a merge's two parents.
    const merge = (
      await tg.raw(bare, ['commit-tree', 'HEAD^{tree}', '-p', 'HEAD~1', '-p', 'HEAD', '-m', 'm'])
    ).stdout.trim();
    expect(await tg.diff(bare, `${merge}^@`, { nameOnly: true })).toEqual(['a']);
    // On a commit with one parent it names one commit, and Git asks for the missing work tree.
    await expect(tg.hasDiff(bare, 'HEAD^@')).rejects.not.toBeInstanceOf(GitArgumentError);
    // An aborted guard run reports the abort, not a refusal.
    const controller = new AbortController();
    controller.abort();
    await expect(
      tg.branchDeleteEx(bare, 'topic@{u}', { force: true, signal: controller.signal }),
    ).rejects.not.toBeInstanceOf(GitArgumentError);
    expect(await tg.hasDiff(bare, 'HEAD', { staged: true })).toBe(true);
    // Git refuses staged with two revisions (usage, exit 129); a non-literal range is refused first.
    const stagedRange: string = 'HEAD~1..HEAD';
    await expect(tg.diff(bare, stagedRange, { staged: true })).rejects.toThrow('one revision');
    await expect(tg.hasDiff(bare, 'HEAD^!' as string, { staged: true })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    // A word with ":" or "{" before its ".." may name one object, so it is left to Git.
    await expect(
      tg.hasDiff(bare, ':/no such subject..x' as string, { staged: true }),
    ).rejects.not.toBeInstanceOf(GitArgumentError);
    await expect(tg.hasDiff(bare, '..' as string, { staged: true })).rejects.toThrow(
      'one revision',
    );
    const lone: string = '..';
    await expect(tg.hasDiff(bare, lone)).rejects.toThrow('pass two commits');
    await expect(tg.hasDiff(bare, unchecked, { mergeBase: true } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    // An empty target or path keeps its own refusal.
    const empty: string = '';
    await expect(tg.diff(bare, empty as never)).rejects.toThrow(/target/);
    await expect(tg.hasDiff(bare, 'HEAD~1..HEAD', { paths: [''] })).rejects.toThrow(/paths/);
  });

  it('branchDelete deletes the branch HEAD points to, as Git does, and it can be restored', async () => {
    await tg.clone(git, join(base, 'work'), join(base, 'copy.git'), { bare: true });
    const runtime = createNodeAdapters();
    const spawned: string[][] = [];
    const exec: ExecAdapter = {
      getCapabilities: () => runtime.exec.getCapabilities(),
      spawn: (options, handlers) => {
        spawned.push(options.argv);
        return runtime.exec.spawn(options, handlers);
      },
    };
    const copy = await tg.openBareRepo(
      { runtime: { ...runtime, exec }, env },
      join(base, 'copy.git'),
    );
    const commit = await tg.revParse(copy, 'refs/heads/main');
    spawned.length = 0;
    await tg.branchDelete(copy, 'main');
    // One Git process: HEAD is not probed first.
    expect(spawned).toHaveLength(1);
    expect(spawned[0]).toEqual(expect.arrayContaining(['branch', '-d', 'main']));
    expect(await tg.refExists(copy, 'refs/heads/main')).toBe(false);
    expect(await tg.symbolicRef(copy, 'HEAD')).toBe('refs/heads/main');
    expect(await tg.log(copy).catch((error: unknown) => error)).toBeInstanceOf(GitError);
    await tg.raw(copy, ['update-ref', 'refs/heads/main', commit]);
    // branchDeleteEx with remote runs Git once too: no remote-tracking branch is HEAD's.
    spawned.length = 0;
    await expect(tg.branchDeleteEx(copy, 'origin/none', { remote: true })).rejects.toThrow(
      GitError,
    );
    expect(spawned).toHaveLength(1);
    expect((await tg.log(copy)).map((c) => c.subject)).toEqual(['second', 'first']);
  });

  it('a guard run aborted or failing after HEAD was read is reported as such', async () => {
    const runtime = createNodeAdapters();
    const controller = new AbortController();
    let abortOn: string | undefined;
    let failOn: string | undefined;
    const exec: ExecAdapter = {
      getCapabilities: () => runtime.exec.getCapabilities(),
      spawn: (options, handlers) => {
        if (failOn !== undefined && options.argv.includes(failOn)) {
          return Promise.resolve({
            stdout: '',
            stderr: 'fatal: listing failed\n',
            exitCode: 128,
            aborted: false,
          });
        }
        if (abortOn !== undefined && options.argv.includes(abortOn)) {
          controller.abort();
        }
        return runtime.exec.spawn(options, handlers);
      },
    };
    const watched = await tg.openBareRepo({ runtime: { ...runtime, exec }, env }, bare.gitDir);
    // Aborted while expanding an "@{" name: the abort, not "cannot tell which branch".
    abortOn = 'check-ref-format';
    const aborted = tg.branchDeleteEx(watched, 'main@{0}', {
      force: true,
      signal: controller.signal,
    });
    await expect(aborted).rejects.toBeInstanceOf(GitError);
    await expect(aborted).rejects.toMatchObject({ kind: 'Aborted' });
    abortOn = undefined;
    // A failed listing of the branch's ref is Git's error, not a guess.
    await tg.branchCreate(bare, 'other');
    failOn = 'for-each-ref';
    await expect(tg.branchDeleteEx(watched, 'other', { force: true })).rejects.toMatchObject({
      kind: 'NonZeroExit',
    });
    failOn = undefined;
    expect(await tg.refExists(bare, 'refs/heads/other')).toBe(true);
    await tg.branchDeleteEx(watched, 'other', { force: true });
  });
  it('manages linked worktrees of a bare repository', async () => {
    const head = (await tg.raw(bare, ['rev-parse', 'HEAD'])).stdout.trim();
    const added = await tg.worktreeAdd(bare, join(base, 'linked'), { branch: 'linked' });
    expect(await tg.branchCurrent(added)).toBe('linked');
    // Git lists the bare repository itself as an entry without HEAD, which is left out. Git on
    // Windows prints the path with forward slashes.
    const listed = (await tg.worktreeList(bare)).map((w) => ({
      ...w,
      path: w.path.replace(/\\/g, '/'),
    }));
    expect(listed).toEqual([
      {
        path: join(base, 'linked').replace(/\\/g, '/'),
        head,
        branch: 'refs/heads/linked',
        locked: false,
        prunable: false,
      },
    ]);
    await tg.worktreeLock(bare, join(base, 'linked'), { reason: 'kept' });
    const gitVersion = await tg.version(git);
    const atLeast = (want: string): boolean => compareVersions(gitVersion, want) >= 0;
    // `git worktree list --porcelain` shows the lock from Git 2.31 on.
    if (atLeast('2.31.0')) {
      expect(await tg.worktreeList(bare)).toMatchObject([{ locked: true, lockReason: 'kept' }]);
    }
    await tg.worktreeUnlock(bare, join(base, 'linked'));
    // An empty reason reaches Git, which records it as a lock without a reason.
    const lockArgv: string[][] = [];
    const audited = await tg.openBareRepo(
      {
        ...git,
        audit: { onAudit: (event) => event.type === 'start' && lockArgv.push(event.argv) },
      },
      bare.gitDir,
    );
    await tg.worktreeLock(audited, join(base, 'linked'), { reason: '' });
    expect(lockArgv.at(-1)?.slice(-3)).toEqual(['--reason', '', join(base, 'linked')]);
    if (atLeast('2.31.0')) {
      const [emptyReason] = await tg.worktreeList(bare);
      expect(emptyReason).toMatchObject({ locked: true });
      expect(emptyReason).not.toHaveProperty('lockReason');
    }
    await tg.worktreeUnlock(bare, join(base, 'linked'));
    const moved = await tg.worktreeMove(bare, join(base, 'linked'), join(base, 'moved'));
    expect(await tg.branchCurrent(moved)).toBe('linked');
    // `git worktree repair` arrived in Git 2.29.
    if (atLeast('2.29.0')) {
      await tg.worktreeRepair(bare);
      await tg.worktreeRepair(bare, [join(base, 'moved')]);
    }
    expect(await tg.worktreePrune(bare, { dryRun: true })).toEqual([]);
    await tg.worktreeRemove(bare, join(base, 'moved'));
    expect(await tg.worktreeList(bare)).toEqual([]);
    // A worktree whose directory is gone is listed as prunable, with Git's reason (Git 2.31 on).
    await tg.worktreeAdd(bare, join(base, 'gone'), { branch: 'gone' });
    await rm(join(base, 'gone'), { recursive: true, force: true });
    if (atLeast('2.31.0')) {
      expect(await tg.worktreeList(bare)).toMatchObject([
        { prunable: true, prunableReason: 'gitdir file points to non-existent location' },
      ]);
    }
    await tg.worktreePrune(bare);
    await tg.branchDelete(bare, 'gone', { force: true });
    await tg.branchDelete(bare, 'linked');
  });
});
