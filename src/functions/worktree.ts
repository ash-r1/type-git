import {
  checkedBooleanOrNo,
  checkedExpiryDate,
  checkedNewBranchName,
  checkedOperand,
  checkedOperands,
  checkedRevision,
  checkedString,
  checkedWorktreeDefaultBranch,
} from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type {
  BareWorktree,
  Repo,
  Worktree,
  WorktreeAddOpts,
  WorktreeListOpts,
  WorktreeLockOpts,
  WorktreeMoveOpts,
  WorktreePruneOpts,
  WorktreeRemoveOpts,
  WorktreeRepairOpts,
  WorktreeRepo,
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { createWorktreeRepo, repoStateOf } from '../internal/repo-state.js';
import { parseLines, parseWorktreeEntries, parseWorktreeList } from '../parsers/index.js';

/**
 * List all worktrees
 *
 * Wraps: `git worktree list --porcelain`
 *
 * The `worktree` functions accept a bare repository too: Git manages the linked worktrees of a
 * bare repository the same way. Git also lists the bare repository itself, as an entry with no
 * HEAD; that entry is left out of the result, which has a `head` for every worktree. With
 * `includeBare`, it is returned too, as `{ path, bare: true }` (tell it apart with
 * `'bare' in entry`).
 *
 * A path that holds a newline is read whole on every Git release, also before Git 2.36 (which
 * added `-z`): Git follows the path with its `HEAD` or `bare` line. Only a path holding a line
 * that is `bare` or `HEAD` and a full object name is cut there. A path that is not valid
 * UTF-8 comes back in Git's C-quoted form, as the functions that return file names give it.
 */
export function worktreeList(
  repo: Repo,
  opts: WorktreeListOpts & { includeBare: true } & ExecOpts,
): Promise<(Worktree | BareWorktree)[]>;
export function worktreeList(
  repo: Repo,
  opts?: WorktreeListOpts & { includeBare?: false | undefined } & ExecOpts,
): Promise<Worktree[]>;
export function worktreeList(
  repo: Repo,
  opts?: WorktreeListOpts & ExecOpts,
): Promise<(Worktree | BareWorktree)[]>;
// Never selected (the second signature matches first): `ReturnType<typeof worktreeList>` and a
// `worktreeList` passed as a value read the last signature, which keeps them `Worktree[]`.
export function worktreeList(
  repo: Repo,
  opts?: WorktreeListOpts & { includeBare?: false | undefined } & ExecOpts,
): Promise<Worktree[]>;
export async function worktreeList(
  repo: Repo,
  opts?: WorktreeListOpts & ExecOpts,
): Promise<(Worktree | BareWorktree)[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const result = await runner.runNamesOrThrow(context, ['worktree', 'list', '--porcelain'], {
    signal: opts?.signal,
  });

  return opts?.includeBare === true
    ? parseWorktreeEntries(result.stdout)
    : parseWorktreeList(result.stdout);
}

/**
 * Add a new worktree and return a repository object for it
 *
 * Wraps: `git worktree add <path>`
 *
 * A relative `path` is read by Git from the work tree, or from the directory of a bare repository
 * opened with an absolute path, while the returned handle keeps `path` as given: pass an absolute
 * path.
 *
 * @returns A WorktreeRepo instance for the newly created worktree
 */
export async function worktreeAdd(
  repo: Repo,
  path: string,
  opts?: WorktreeAddOpts & ExecOpts,
): Promise<WorktreeRepo> {
  const state = repoStateOf(repo);
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('worktreeAdd', opts);
  const args = ['worktree', 'add'];

  if (opts?.detach) {
    args.push('--detach');
  }

  checkedBooleanOrNo('worktreeAdd', 'track', opts?.track);
  if (opts?.track === 'no') {
    args.push('--no-track');
  } else if (opts?.track) {
    args.push('--track');
  }

  // New options
  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.checkout === true) {
    args.push('--checkout');
  } else if (opts?.checkout === false) {
    args.push('--no-checkout');
  }

  if (opts?.lock) {
    args.push('--lock');
  }

  if (opts?.orphan) {
    args.push('--orphan');
  }

  if (opts?.lockReason !== undefined) {
    args.push('--reason', opts.lockReason);
  }

  if (opts?.guessRemote !== undefined) {
    args.push(opts.guessRemote ? '--guess-remote' : '--no-guess-remote');
  }

  args.push(...relativePathsArgs(opts?.relativePaths));

  // -b must come before path. Git hands it to a `git branch` child without `--` (or checks it
  // directly with --orphan), so it must be a valid new branch name; --orphan -b names the
  // orphan branch.
  if (opts?.branch !== undefined) {
    args.push('-b', checkedNewBranchName('worktreeAdd', 'branch', opts.branch));
  } else if (opts?.forceBranch !== undefined) {
    args.push('-B', checkedNewBranchName('worktreeAdd', 'forceBranch', opts.forceBranch));
  } else if (!opts?.detach && opts?.commitish === undefined) {
    // Without -b, --detach or a commit-ish Git names the branch after the path.
    checkedWorktreeDefaultBranch('worktreeAdd', path);
  }

  args.push(checkedOperand('worktreeAdd', 'path', path));

  // Add commit-ish after path (e.g., branch name, tag, or commit hash)
  if (opts?.commitish !== undefined) {
    args.push(checkedRevision('worktreeAdd', 'commitish', opts.commitish));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
  });

  // Return a new WorktreeRepo for the newly created worktree, preserving LFS mode
  return createWorktreeRepo(state.runner, path, state.lfsMode, state.literalPathspecs === true);
}

/**
 * Remove a worktree
 *
 * Wraps: `git worktree remove <path>`
 */
export async function worktreeRemove(
  repo: Repo,
  path: string,
  opts?: WorktreeRemoveOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['worktree', 'remove'];

  if (opts?.force) {
    args.push('--force');
  }

  args.push(checkedOperand('worktreeRemove', 'path', path));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Prune stale worktree references
 *
 * Wraps: `git worktree prune`
 */
export async function worktreePrune(
  repo: Repo,
  opts?: WorktreePruneOpts & ExecOpts,
): Promise<string[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['worktree', 'prune'];

  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  if (opts?.verbose) {
    args.push('--verbose');
  }

  // New options
  if (opts?.expire !== undefined) {
    args.push(`--expire=${checkedExpiryDate('worktreePrune', 'expire', opts.expire)}`);
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  // Parse pruned paths from output
  return parseLines(result.stdout);
}

/**
 * Lock a worktree
 *
 * Wraps: `git worktree lock <path>`
 */
export async function worktreeLock(
  repo: Repo,
  path: string,
  opts?: WorktreeLockOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['worktree', 'lock'];

  // An empty reason is passed too, as worktreeAdd passes an empty lockReason; Git then records
  // an empty reason, which is what a lock without --reason records.
  if (opts?.reason !== undefined) {
    args.push('--reason', checkedString('worktreeLock', 'reason', opts.reason));
  }

  args.push(checkedOperand('worktreeLock', 'path', path));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Unlock a worktree
 *
 * Wraps: `git worktree unlock <path>`
 */
export async function worktreeUnlock(repo: Repo, path: string, opts?: ExecOpts): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    ['worktree', 'unlock', checkedOperand('worktreeUnlock', 'path', path)],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Move a worktree to a new location and return a repository object for it
 *
 * Wraps: `git worktree move <src> <dst>`
 *
 * As with `worktreeAdd`, the returned handle keeps `dst` as given: pass an absolute path.
 *
 * @returns A WorktreeRepo instance for the worktree at the new location
 */
export async function worktreeMove(
  repo: Repo,
  src: string,
  dst: string,
  opts?: WorktreeMoveOpts & ExecOpts,
): Promise<WorktreeRepo> {
  const state = repoStateOf(repo);
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  const args = ['worktree', 'move'];

  if (opts?.force) {
    args.push('--force');
  }

  args.push(...relativePathsArgs(opts?.relativePaths));

  args.push(checkedOperand('worktreeMove', 'src', src), checkedOperand('worktreeMove', 'dst', dst));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  // Return a new WorktreeRepo for the worktree at the new location, preserving LFS mode
  return createWorktreeRepo(state.runner, dst, state.lfsMode, state.literalPathspecs === true);
}

/**
 * Repair worktree administrative files
 *
 * Wraps: `git worktree repair`
 */
export async function worktreeRepair(
  repo: Repo,
  paths?: string[],
  opts?: WorktreeRepairOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['worktree', 'repair', ...relativePathsArgs(opts?.relativePaths)];

  if (paths && paths.length > 0) {
    args.push(...checkedOperands('worktreeRepair', 'paths', paths));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/** `--[no-]relative-paths` for worktree add, move and repair. */
function relativePathsArgs(relativePaths: boolean | undefined): string[] {
  if (relativePaths === undefined) {
    return [];
  }
  return [relativePaths ? '--relative-paths' : '--no-relative-paths'];
}
