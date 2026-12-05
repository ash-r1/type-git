import type { Git } from '../../src/core/git.js';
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
  git: Git,
  directory: string,
  files: WorkflowFiles,
): Promise<void> {
  const check = (condition: boolean, message: string): void => {
    if (!condition) throw new Error(message);
  };
  const worktree = (repo: Awaited<ReturnType<Git['open']>>): WorktreeRepo => {
    if (!('workdir' in repo)) throw new Error('expected a worktree repository');
    return repo;
  };
  const identify = async (repo: WorktreeRepo): Promise<void> => {
    await repo.config.set('user.name', 'Workflow test');
    await repo.config.set('user.email', 'workflow@example.com');
    // Only HOME is isolated, so keep system settings (Git for Windows sets core.autocrlf=true)
    // from changing line endings or asking for signatures.
    await repo.config.set('core.autocrlf', 'false');
    await repo.config.setRaw('commit.gpgsign', 'false');
    await repo.config.setRaw('tag.gpgSign', 'false');
  };
  const rejectsWith = async (
    action: () => Promise<unknown>,
    test: (error: unknown) => boolean,
  ): Promise<boolean> => {
    try { await action(); return false; } catch (error) { return test(error); }
  };

  // --- history on a single branch -------------------------------------------------------------
  const repo = worktree(await git.init(`${directory}/work`, { initialBranch: 'main' }));
  await identify(repo);
  await files.write(`${repo.workdir}/a.txt`, 'one\n');
  await repo.add('a.txt');
  const first = await repo.commit({ message: 'first' });
  check(/^[0-9a-f]{40,64}$/.test(first.hash), 'commit must return the new hash');
  check(await repo.branch.current() === 'main', 'current branch must be main');

  // --- branches, switch, merge (fast-forward) -------------------------------------------------
  await repo.switch('feature', { create: true });
  check(await repo.branch.current() === 'feature', 'switch --create must move HEAD');
  await files.write(`${repo.workdir}/b.txt`, 'feature\n');
  await repo.add('b.txt');
  await repo.commit({ message: 'feature work' });
  const branches = await repo.branch.list();
  const branchNames = branches.map((b) => b.name).sort().join(',');
  check(branchNames === 'feature,main', 'branch list must name both branches');
  const currentName = branches.find((b) => b.current)?.name;
  check(currentName === 'feature', 'branch list must mark the current branch');
  await repo.switch('main');
  const fastForward = await repo.merge('feature');
  check(
    fastForward.success && fastForward.fastForward === true,
    'merging a descendant must fast-forward',
  );
  const latest = (await repo.log({ maxCount: 1 }))[0];
  check(latest?.subject === 'feature work', 'log must show the merged commit');

  // --- restore and reset ----------------------------------------------------------------------
  await files.write(`${repo.workdir}/a.txt`, 'changed\n');
  check((await repo.status()).entries.some((e) => e.path === 'a.txt'), 'status must report the edit');
  const names = await repo.diff(undefined, { nameOnly: true });
  check(names.length === 1 && names[0] === 'a.txt', 'diff --name-only must list the edited path');
  await repo.restore('a.txt');
  const restored = await files.read(`${repo.workdir}/a.txt`);
  check(restored === 'one\n', 'restore must bring back the committed content');
  await files.write(`${repo.workdir}/a.txt`, 'staged\n');
  await repo.add('a.txt');
  await repo.restore('a.txt', { staged: true });
  const unstaged = (await repo.status()).entries.find((e) => e.path === 'a.txt');
  check(unstaged?.index === '.', 'restore --staged must unstage');
  await repo.reset('HEAD', { mode: 'hard' });
  const afterReset = (await repo.status()).entries;
  check(afterReset.length === 0, `reset --hard must clean the worktree: ${JSON.stringify(afterReset)}`);

  // --- stash ----------------------------------------------------------------------------------
  await files.write(`${repo.workdir}/a.txt`, 'stashed\n');
  await repo.stash.push({ message: 'wip' });
  check(await files.read(`${repo.workdir}/a.txt`) === 'one\n', 'stash push must clean the worktree');
  const stashes = await repo.stash.list();
  check(
    stashes.length === 1 && stashes[0]?.index === 0 && stashes[0].message.includes('wip'),
    'stash list must parse the entry',
  );
  await repo.stash.pop();
  check(await files.read(`${repo.workdir}/a.txt`) === 'stashed\n', 'stash pop must restore the change');
  check((await repo.stash.list()).length === 0, 'stash pop must drop the entry');
  await repo.reset('HEAD', { mode: 'hard' });

  // --- merge conflict -------------------------------------------------------------------------
  await repo.switch('conflict', { create: true });
  await files.write(`${repo.workdir}/a.txt`, 'theirs\n');
  await repo.commit({ message: 'theirs', all: true });
  await repo.switch('main');
  await files.write(`${repo.workdir}/a.txt`, 'ours\n');
  await repo.commit({ message: 'ours', all: true });
  const conflicted = await repo.merge('conflict');
  check(
    !conflicted.success && conflicted.conflicts?.includes('a.txt') === true,
    'a conflicting merge must report the path',
  );
  await repo.merge('conflict', { abort: true });
  check((await repo.status()).entries.length === 0, 'merge --abort must restore the worktree');

  // --- rebase ---------------------------------------------------------------------------------
  await repo.switch('topic', { create: true, startPoint: 'HEAD~1' });
  await files.write(`${repo.workdir}/c.txt`, 'topic\n');
  await repo.add('c.txt');
  await repo.commit({ message: 'topic work' });
  await repo.rebase({ upstream: 'main' });
  const rebased = await repo.log({ maxCount: 2 });
  check(rebased.map((c) => c.subject).join('|') === 'topic work|ours', 'rebase must replay onto main');
  await repo.switch('main');

  // --- tags -----------------------------------------------------------------------------------
  await repo.tag.create('v1.0.0', { message: 'release' });
  check((await repo.tag.list()).includes('v1.0.0'), 'tag list must include the annotated tag');

  // --- remote round trip ----------------------------------------------------------------------
  const origin = `${directory}/origin.git`;
  await git.init(origin, { bare: true, initialBranch: 'main' });
  await repo.remote.add('origin', origin);
  await repo.push({ remote: 'origin', refspec: 'main', setUpstream: true });
  await repo.push({ remote: 'origin', tags: true });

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
    await git.clone(originUrl, `${directory}/clone`, {
      onProgress: (event: GitProgress) => progress.push(event),
    }),
  );
  await identify(clone);
  check((await clone.tag.list()).includes('v1.0.0'), 'clone must bring the tags');
  check(progress.length > 0, 'clone over file:// must report progress');
  check(
    progress.every((e) => e.percent === null || (e.percent >= 0 && e.percent <= 100)),
    'clone progress must stay within 0-100%',
  );

  await files.write(`${clone.workdir}/d.txt`, 'from clone\n');
  await clone.add('d.txt');
  await clone.commit({ message: 'from clone' });
  await clone.push();
  await repo.fetch({ remote: 'origin' });
  check((await repo.revListCount('main..origin/main')) === 1, 'fetch must bring the new commit');
  await repo.pull({ ff: 'only' });
  const pulled = await files.read(`${repo.workdir}/d.txt`);
  check(pulled === 'from clone\n', 'pull must update the worktree');

  // --- typed errors and cancellation ----------------------------------------------------------
  const isGitError = (error: unknown): boolean => error instanceof GitError;
  check(
    await rejectsWith(() => repo.switch('no-such-branch'), isGitError),
    'a failing command must throw GitError',
  );
  check(
    await rejectsWith(() => git.open(`${directory}/not-a-repo`), isGitError),
    'opening a non-repository must throw GitError',
  );
  const controller = new AbortController();
  controller.abort();
  check(
    await rejectsWith(
      () => repo.log({ signal: controller.signal }),
      (error) => error instanceof GitError && error.kind === 'Aborted',
    ),
    'an aborted signal must reject with Aborted',
  );
}
