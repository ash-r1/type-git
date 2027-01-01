import {
  checkedBooleanOrNo,
  checkedNewBranchName,
  checkedOperand,
  checkedOptionValue,
  checkedRevision,
} from '../core/operands.js';
import { validateInput, validateOptions, validatePathInput } from '../core/option-rules.js';
import type { CheckoutBranchOpts, CheckoutPathOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts, PathspecStdinOpts } from '../core/types.js';
import { lfsModeEnv, repoStateOf } from '../internal/repo-state.js';
import { pathspecStdin } from './shared.js';

/**
 * Checkout a branch, tag, or commit (branch switching mode)
 *
 * Wraps: `git checkout <branch> --`
 *
 * @example
 * ```typescript
 * await legacy.checkout(repo, 'main');
 * await legacy.checkout(repo, 'feature', { createBranch: true });
 * await legacy.checkout(repo, 'feature', { createBranch: true, startPoint: 'origin/main' });
 * ```
 */
export async function checkout(
  repo: WorktreeRepo,
  target: string,
  opts?: CheckoutBranchOpts & ExecOpts,
): Promise<void>;

export function checkout(
  repo: WorktreeRepo,
  paths: [],
  opts: CheckoutPathOpts & { pathspecFromFile: string } & PathspecStdinOpts & ExecOpts,
): Promise<void>;

export function checkout(
  repo: WorktreeRepo,
  paths: string[],
  opts?: CheckoutPathOpts & { pathspecFromFile?: undefined; stdin?: undefined } & ExecOpts,
): Promise<void>;

export async function checkout(
  repo: WorktreeRepo,
  targetOrPaths: string | string[],
  opts?: (CheckoutBranchOpts | CheckoutPathOpts) & PathspecStdinOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  if (!Array.isArray(targetOrPaths)) {
    // An empty startPoint is refused below by checkedRevision, before Git runs.
    const branchOpts = opts as CheckoutBranchOpts | undefined;
    validateInput(
      'checkoutTarget',
      {
        target: targetOrPaths,
        track: branchOpts?.track,
        createBranch: branchOpts?.createBranch,
        forceCreateBranch: branchOpts?.forceCreateBranch,
        orphan: branchOpts?.orphan,
      },
      'checkout',
    );
  }
  validateOptions(Array.isArray(targetOrPaths) ? 'checkoutPath' : 'checkoutBranch', opts);
  // Read the progress option and callbacks once, so a getter gives the argv and the runner the
  // same values.
  const progress = (opts as { progress?: boolean } | undefined)?.progress;
  const onProgress = opts?.onProgress;
  const onLfsProgress = opts?.onLfsProgress;
  const args = ['checkout'];

  // Determine mode based on first argument type
  const isPathMode = Array.isArray(targetOrPaths);

  if (isPathMode) {
    validatePathInput('checkout', targetOrPaths as string[], opts as CheckoutPathOpts);
    validateInput(
      'checkoutPaths',
      {
        paths: targetOrPaths,
        pathspecFromFile: (opts as CheckoutPathOpts | undefined)?.pathspecFromFile,
      },
      'checkout',
    );
    // Pathspec mode: git checkout [<tree-ish>] -- <pathspec>...
    const pathOpts = opts as (CheckoutPathOpts & ExecOpts) | undefined;

    if (pathOpts?.force) {
      args.push('--force');
    }

    if (pathOpts?.quiet) {
      args.push('--quiet');
    }

    // Git reports progress to a pipe only with --progress; an explicit `progress` wins.
    if (progress === true || (progress === undefined && (onProgress || onLfsProgress))) {
      args.push('--progress');
    } else if (progress === false) {
      args.push('--no-progress');
    }

    if (pathOpts?.overlay !== undefined) {
      args.push(pathOpts.overlay ? '--overlay' : '--no-overlay');
    }

    if (pathOpts?.ours) {
      args.push('--ours');
    }

    if (pathOpts?.theirs) {
      args.push('--theirs');
    }

    if (pathOpts?.pathspecFromFile !== undefined) {
      args.push(`--pathspec-from-file=${pathOpts.pathspecFromFile}`);
      if (pathOpts.pathspecFileNul) {
        args.push('--pathspec-file-nul');
      }
    }

    // Add source tree-ish if specified
    if (pathOpts?.source !== undefined) {
      args.push(checkedRevision('checkout', 'source', pathOpts.source));
    }

    // Add -- separator and pathspecs
    args.push('--');
    args.push(...targetOrPaths);
  } else {
    // Branch switching mode: git checkout <branch>
    const branchOpts = opts as (CheckoutBranchOpts & ExecOpts) | undefined;

    if (branchOpts?.force) {
      args.push('--force');
    }

    checkedBooleanOrNo('checkout', 'track', branchOpts?.track);
    if (branchOpts?.track === 'no') {
      args.push('--no-track');
    } else if (branchOpts?.track) {
      args.push('--track');
    }

    if (branchOpts?.createReflog) {
      args.push('-l');
    }

    if (branchOpts?.guess !== undefined) {
      args.push(branchOpts.guess ? '--guess' : '--no-guess');
    }

    if (branchOpts?.quiet) {
      args.push('--quiet');
    }

    // Git reports progress to a pipe only with --progress; an explicit `progress` wins.
    if (progress === true || (progress === undefined && (onProgress || onLfsProgress))) {
      args.push('--progress');
    } else if (progress === false) {
      args.push('--no-progress');
    }

    if (branchOpts?.recurseSubmodules) {
      args.push('--recurse-submodules');
    }

    if (branchOpts?.merge) {
      args.push('--merge');
    }

    if (branchOpts?.conflict !== undefined) {
      args.push(`--conflict=${checkedOptionValue('checkout', 'conflict', branchOpts.conflict)}`);
    }

    if (branchOpts?.detach) {
      args.push('--detach');
    }

    if (branchOpts?.overwriteIgnore === false) {
      args.push('--no-overwrite-ignore');
    }

    if (branchOpts?.ignoreOtherWorktrees) {
      args.push('--ignore-other-worktrees');
    }

    // -b, -B and --orphan take the branch as their value, so it must follow them directly.
    const target = checkedOperand('checkout', 'target', targetOrPaths);
    if (branchOpts?.createBranch || branchOpts?.forceCreateBranch || branchOpts?.orphan) {
      checkedNewBranchName('checkout', 'target', target);
    }
    if (branchOpts?.forceCreateBranch) {
      args.push('-B', target);
    } else if (branchOpts?.createBranch) {
      args.push('-b', target);
    } else if (branchOpts?.orphan) {
      args.push('--orphan', target);
    } else {
      args.push(target);
    }

    if (branchOpts?.startPoint !== undefined) {
      args.push(checkedRevision('checkout', 'startPoint', branchOpts.startPoint));
    }
    // Without the separator Git checks out a file of the target's name from the index, dropping
    // its local changes, when no branch or commit has that name.
    args.push('--');
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    stdin: pathspecStdin('checkout', opts as PathspecStdinOpts & { pathspecFromFile?: string }),
    onProgress,
    onLfsProgress,
    env: lfsModeEnv(state),
  });
}
