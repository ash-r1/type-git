import type { GitContext } from '../../src/core/context.js';
import * as tg from '../support/api.js';
import type { WorktreeRepo } from '../../src/core/repo.js';
import { GitError, type GitProgress } from '../../src/core/types.js';

/**
 * Everyday high-level workflows, run unchanged against the Node, Bun and Deno adapters.
 *
 * The adapter smoke tests cover process spawning; this contract covers what users build on top:
 * branches, switch/restore/reset, stash, merge (fast-forward and conflict), rebase, tags,
 * a remote round trip (clone with progress, push, fetch, pull), typed errors and cancellation.
 * It uses only `git` and the files the caller writes, so it needs no runtime-specific API.
 */
export type WorkflowFiles = {
  write: (path: string, value: string) => Promise<void>;
  read: (path: string) => Promise<string>;
};

export async function checkWorkflowContract(
  git: GitContext,
  directory: string,
  files: WorkflowFiles,
): Promise<void> {
  const check = (condition: boolean, message: string): void => {
    if (!condition) throw new Error(message);
  };
  const worktree = (repo: tg.Repo): WorktreeRepo => {
    if (!('workdir' in repo)) throw new Error('expected a worktree repository');
    return repo;
  };
  const identify = async (repo: WorktreeRepo): Promise<void> => {
    await tg.configSet(repo, 'user.name', 'Workflow test');
    await tg.configSet(repo, 'user.email', 'workflow@example.com');
    // Only HOME is isolated, so keep system settings (Git for Windows sets core.autocrlf=true)
    // from changing line endings or asking for signatures.
    await tg.configSet(repo, 'core.autocrlf', 'false');
    await tg.configSetRaw(repo, 'commit.gpgsign', 'false');
    await tg.configSetRaw(repo, 'tag.gpgSign', 'false');
  };
  const rejectsWith = async (
    action: () => Promise<unknown>,
    test: (error: unknown) => boolean,
  ): Promise<boolean> => {
    try { await action(); return false; } catch (error) { return test(error); }
  };

  // --- history on a single branch -------------------------------------------------------------
  // Two calls, so the contract holds on Git before 2.28, which has no --initial-branch.
  const repo = worktree(await tg.init(git, `${directory}/work`));
  await tg.symbolicRef(repo, 'HEAD', 'refs/heads/main');
  await identify(repo);
  await files.write(`${repo.workdir}/a.txt`, 'one\n');
  await tg.add(repo, 'a.txt');
  const first = await tg.commitEx(repo, { message: 'first' });
  check(/^[0-9a-f]{40,64}$/.test(first.hash), 'commit must return the new hash');
  check(await tg.branchCurrent(repo) === 'main', 'current branch must be main');

  // --- branches, switch, merge (fast-forward) -------------------------------------------------
  await tg.switch(repo, 'feature', { create: true });
  check(await tg.branchCurrent(repo) === 'feature', 'switch --create must move HEAD');
  await files.write(`${repo.workdir}/b.txt`, 'feature\n');
  await tg.add(repo, 'b.txt');
  await tg.commit(repo, { message: 'feature work' });
  const branches = await tg.branchList(repo);
  const branchNames = branches.map((b) => b.name).sort().join(',');
  check(branchNames === 'feature,main', 'branch list must name both branches');
  const currentName = branches.find((b) => b.current)?.name;
  check(currentName === 'feature', 'branch list must mark the current branch');
  await tg.switch(repo, 'main');
  const fastForward = await tg.mergeEx(repo, 'feature');
  check(
    fastForward.success && fastForward.fastForward === true,
    'merging a descendant must fast-forward',
  );
  const latest = (await tg.log(repo, { maxCount: 1 }))[0];
  check(latest?.subject === 'feature work', 'log must show the merged commit');

  // --- restore and reset ----------------------------------------------------------------------
  await files.write(`${repo.workdir}/a.txt`, 'changed\n');
  check((await tg.status(repo)).entries.some((e) => e.path === 'a.txt'), 'status must report the edit');
  const names = await tg.diff(repo, undefined, { nameOnly: true });
  check(names.length === 1 && names[0] === 'a.txt', 'diff --name-only must list the edited path');
  await tg.restore(repo, 'a.txt');
  const restored = await files.read(`${repo.workdir}/a.txt`);
  check(restored === 'one\n', 'restore must bring back the committed content');
  await files.write(`${repo.workdir}/a.txt`, 'staged\n');
  await tg.add(repo, 'a.txt');
  await tg.restore(repo, 'a.txt', { staged: true });
  const unstaged = (await tg.status(repo)).entries.find((e) => e.path === 'a.txt');
  check(unstaged?.index === '.', 'restore --staged must unstage');
  await tg.reset(repo, 'HEAD', { mode: 'hard' });
  const afterReset = (await tg.status(repo)).entries;
  check(afterReset.length === 0, `reset --hard must clean the worktree: ${JSON.stringify(afterReset)}`);

  // --- stash ----------------------------------------------------------------------------------
  await files.write(`${repo.workdir}/a.txt`, 'stashed\n');
  await tg.stashPush(repo, { message: 'wip' });
  check(await files.read(`${repo.workdir}/a.txt`) === 'one\n', 'stash push must clean the worktree');
  const stashes = await tg.stashList(repo);
  check(
    stashes.length === 1 && stashes[0]?.index === 0 && stashes[0].message.includes('wip'),
    'stash list must parse the entry',
  );
  await tg.stashPop(repo);
  check(await files.read(`${repo.workdir}/a.txt`) === 'stashed\n', 'stash pop must restore the change');
  check((await tg.stashList(repo)).length === 0, 'stash pop must drop the entry');
  await tg.reset(repo, 'HEAD', { mode: 'hard' });

  // --- merge conflict -------------------------------------------------------------------------
  await tg.switch(repo, 'conflict', { create: true });
  await files.write(`${repo.workdir}/a.txt`, 'theirs\n');
  await tg.commit(repo, { message: 'theirs', all: true });
  await tg.switch(repo, 'main');
  await files.write(`${repo.workdir}/a.txt`, 'ours\n');
  await tg.commit(repo, { message: 'ours', all: true });
  const conflicted = await tg.mergeEx(repo, 'conflict');
  check(
    !conflicted.success && conflicted.conflicts?.includes('a.txt') === true,
    'a conflicting merge must report the path',
  );
  await tg.merge(repo, 'conflict', { abort: true });
  check((await tg.status(repo)).entries.length === 0, 'merge --abort must restore the worktree');

  // --- rebase ---------------------------------------------------------------------------------
  await tg.switch(repo, 'topic', { create: true, startPoint: 'HEAD~1' });
  await files.write(`${repo.workdir}/c.txt`, 'topic\n');
  await tg.add(repo, 'c.txt');
  await tg.commit(repo, { message: 'topic work' });
  await tg.rebase(repo, { upstream: 'main' });
  const rebased = await tg.log(repo, { maxCount: 2 });
  check(rebased.map((c) => c.subject).join('|') === 'topic work|ours', 'rebase must replay onto main');
  await tg.switch(repo, 'main');

  // --- tags -----------------------------------------------------------------------------------
  await tg.tagCreate(repo, 'v1.0.0', { message: 'release' });
  check((await tg.tagList(repo)).includes('v1.0.0'), 'tag list must include the annotated tag');

  // --- remote round trip ----------------------------------------------------------------------
  const origin = `${directory}/origin.git`;
  await tg.symbolicRef(await tg.init(git, origin, { bare: true }), 'HEAD', 'refs/heads/main');
  await tg.remoteAdd(repo, 'origin', origin);
  await tg.push(repo, { remote: 'origin', refspec: 'main', setUpstream: true });
  await tg.push(repo, { remote: 'origin', tags: true });

  // A plain local path takes Git's local-clone shortcut, which prints no progress; a file:// URL
  // goes through the transport and reports it.
  // Git percent-decodes file:// URLs, so encode each path segment (keeping a Windows drive).
  const originPath = origin
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => (/^[A-Za-z]:$/.test(segment) ? segment : encodeURIComponent(segment)))
    .join('/');
  const originUrl = originPath.startsWith('/') ? `file://${originPath}` : `file:///${originPath}`;
  const progress: GitProgress[] = [];
  const clone = worktree(
    await tg.clone(git, originUrl, `${directory}/clone`, {
      onProgress: (event: GitProgress) => progress.push(event),
    }),
  );
  await identify(clone);
  check((await tg.tagList(clone)).includes('v1.0.0'), 'clone must bring the tags');
  check(progress.length > 0, 'clone over file:// must report progress');
  check(
    progress.every((e) => e.percent === null || (e.percent >= 0 && e.percent <= 100)),
    'clone progress must stay within 0-100%',
  );

  await files.write(`${clone.workdir}/d.txt`, 'from clone\n');
  await tg.add(clone, 'd.txt');
  await tg.commit(clone, { message: 'from clone' });
  await tg.push(clone);
  await tg.fetch(repo, { remote: 'origin' });
  check((await tg.revListCount(repo, 'main..origin/main')) === 1, 'fetch must bring the new commit');
  await tg.pull(repo, { ff: 'only' });
  const pulled = await files.read(`${repo.workdir}/d.txt`);
  check(pulled === 'from clone\n', 'pull must update the worktree');

  // --- typed errors and cancellation ----------------------------------------------------------
  const isGitError = (error: unknown): boolean => error instanceof GitError;
  check(
    await rejectsWith(() => tg.switch(repo, 'no-such-branch'), isGitError),
    'a failing command must throw GitError',
  );
  check(
    await rejectsWith(() => tg.openRepo(git, `${directory}/not-a-repo`), isGitError),
    'opening a non-repository must throw GitError',
  );
  const controller = new AbortController();
  controller.abort();
  check(
    await rejectsWith(
      () => tg.log(repo, { signal: controller.signal }),
      (error) => error instanceof GitError && error.kind === 'Aborted',
    ),
    'an aborted signal must reject with Aborted',
  );
}
