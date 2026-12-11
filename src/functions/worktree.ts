import {
  checkedExpiryDate,
  checkedNewBranchName,
  checkedOperand,
  checkedOperands,
  checkedRevision,
  checkedWorktreeDefaultBranch,
} from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type {
  Worktree,
  WorktreeAddOpts,
  WorktreeLockOpts,
  WorktreeMoveOpts,
  WorktreePruneOpts,
  WorktreeRemoveOpts,
  WorktreeRepo,
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { WorktreeRepoImpl } from '../impl/worktree-repo-impl.js';
import { repoStateOf, type WorktreeRepoHandle } from '../internal/repo-state.js';
import { parseLines, parseWorktreeList } from '../parsers/index.js';

export async function worktreeList(repo: WorktreeRepoHandle, opts?: ExecOpts): Promise<Worktree[]> {
  const { runner, context } = repoStateOf(repo);
  const result = await runner.runOrThrow(context, ['worktree', 'list', '--porcelain'], {
    signal: opts?.signal,
  });

  return parseWorktreeList(result.stdout);
}

export async function worktreeAdd(
  repo: WorktreeRepoHandle,
  path: string,
  opts?: WorktreeAddOpts & ExecOpts,
): Promise<WorktreeRepo> {
  const state = repoStateOf(repo);
  const { runner, context } = state;
  validateOptions('worktreeAdd', opts);
  const args = ['worktree', 'add'];

  if (opts?.detach) {
    args.push('--detach');
  }

  if (opts?.track) {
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

  // -b must come before path. Git hands it to a `git branch` child without `--` (or checks it
  // directly with --orphan), so it must be a valid new branch name; --orphan -b names the
  // orphan branch.
  if (opts?.branch !== undefined) {
    args.push('-b', checkedNewBranchName('worktree.add', 'branch', opts.branch));
  } else if (!opts?.detach && opts?.commitish === undefined) {
    // Without -b, --detach or a commit-ish Git names the branch after the path.
    checkedWorktreeDefaultBranch('worktree.add', path);
  }

  args.push(checkedOperand('worktree.add', 'path', path));

  // Add commit-ish after path (e.g., branch name, tag, or commit hash)
  if (opts?.commitish !== undefined) {
    args.push(checkedRevision('worktree.add', 'commitish', opts.commitish));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
  });

  // Return a new WorktreeRepo for the newly created worktree, preserving LFS mode
  return new WorktreeRepoImpl(runner, path, { lfs: state.lfsMode });
}

export async function worktreeRemove(
  repo: WorktreeRepoHandle,
  path: string,
  opts?: WorktreeRemoveOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['worktree', 'remove'];

  if (opts?.force) {
    args.push('--force');
  }

  args.push(checkedOperand('worktree.remove', 'path', path));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function worktreePrune(
  repo: WorktreeRepoHandle,
  opts?: WorktreePruneOpts & ExecOpts,
): Promise<string[]> {
  const { runner, context } = repoStateOf(repo);
  const args = ['worktree', 'prune'];

  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  if (opts?.verbose) {
    args.push('--verbose');
  }

  // New options
  if (opts?.expire !== undefined) {
    args.push(`--expire=${checkedExpiryDate('worktree.prune', 'expire', opts.expire)}`);
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  // Parse pruned paths from output
  return parseLines(result.stdout);
}

export async function worktreeLock(
  repo: WorktreeRepoHandle,
  path: string,
  opts?: WorktreeLockOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['worktree', 'lock'];

  if (opts?.reason) {
    args.push('--reason', opts.reason);
  }

  args.push(checkedOperand('worktree.lock', 'path', path));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

export async function worktreeUnlock(
  repo: WorktreeRepoHandle,
  path: string,
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    ['worktree', 'unlock', checkedOperand('worktree.unlock', 'path', path)],
    {
      signal: opts?.signal,
    },
  );
}

export async function worktreeMove(
  repo: WorktreeRepoHandle,
  src: string,
  dst: string,
  opts?: WorktreeMoveOpts & ExecOpts,
): Promise<WorktreeRepo> {
  const state = repoStateOf(repo);
  const { runner, context } = state;
  const args = ['worktree', 'move'];

  if (opts?.force) {
    args.push('--force');
  }

  args.push(
    checkedOperand('worktree.move', 'src', src),
    checkedOperand('worktree.move', 'dst', dst),
  );

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  // Return a new WorktreeRepo for the worktree at the new location, preserving LFS mode
  return new WorktreeRepoImpl(runner, dst, { lfs: state.lfsMode });
}

export async function worktreeRepair(
  repo: WorktreeRepoHandle,
  paths?: string[],
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['worktree', 'repair'];

  if (paths && paths.length > 0) {
    args.push(...checkedOperands('worktree.repair', 'paths', paths));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}
