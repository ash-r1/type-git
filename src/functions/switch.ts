import { checkedNewBranchName, checkedOperand, checkedRevision } from '../core/operands.js';
import { validateInput, validateOptions } from '../core/option-rules.js';
import type { SwitchOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { lfsModeEnv, repoStateOf } from '../internal/repo-state.js';

/**
 * Switch branches
 *
 * Wraps: `git switch`
 *
 * Exported from `type-git` as `switch`. `switch` is a reserved word, so call it through a
 * namespace import (`git.switch(...)`) or import it under another name
 * (`import { switch as switchBranch } from 'type-git'`).
 *
 * @example
 * ```typescript
 * await git.switch(repo, 'main');
 * await git.switch(repo, 'new-branch', { create: true });
 * ```
 */
export async function switchBranch(
  repo: WorktreeRepo,
  branch: string,
  opts?: SwitchOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { runner, context } = state;
  // An empty startPoint is refused below by checkedRevision, before Git runs.
  validateInput(
    'switchTarget',
    {
      branch,
      track: opts?.track,
      create: opts?.create,
      forceCreate: opts?.forceCreate,
      orphan: opts?.orphan,
    },
    'switch',
  );
  validateOptions('switch', opts);
  const args = ['switch'];

  if (opts?.discard) {
    args.push('--discard-changes');
  }

  if (opts?.track) {
    args.push('--track');
  }

  if (opts?.detach) {
    args.push('--detach');
  }

  // New options
  if (opts?.guess !== undefined) {
    args.push(opts.guess ? '--guess' : '--no-guess');
  }

  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.recurseSubmodules) {
    args.push('--recurse-submodules');
  }

  if (opts?.merge) {
    args.push('--merge');
  }

  if (opts?.conflict) {
    args.push(`--conflict=${opts.conflict}`);
  }

  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.overwriteIgnore === false) {
    args.push('--no-overwrite-ignore');
  }

  if (opts?.ignoreOtherWorktrees) {
    args.push('--ignore-other-worktrees');
  }

  // -c, -C and --orphan take the branch as their value, so it must follow them directly.
  const target = checkedOperand('switch', 'branch', branch);
  if (opts?.create || opts?.forceCreate || opts?.orphan) {
    checkedNewBranchName('switch', 'branch', target);
  }
  if (opts?.create) {
    args.push('-c', target);
  } else if (opts?.forceCreate) {
    args.push('-C', target);
  } else if (opts?.orphan) {
    args.push('--orphan', target);
  } else {
    args.push(target);
  }

  if (opts?.startPoint !== undefined) {
    args.push(checkedRevision('switch', 'startPoint', opts.startPoint));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    env: lfsModeEnv(state),
  });
}
