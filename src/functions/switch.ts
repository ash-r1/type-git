import type { SwitchTarget } from '../core/literal-values.js';
import {
  checkedNewBranchName,
  checkedOperand,
  checkedOptionValue,
  checkedRevision,
} from '../core/operands.js';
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
 *
 * A literal `branch` that Git refuses in every repository is a type error (see `SwitchTarget`):
 * `''`, and an invalid new branch name with `create`, `forceCreate` or `orphan` set to `true`.
 * A caller generic over the target passes the type argument explicitly: `switch<string>(...)`.
 */
export function switchBranch<
  T extends string,
  Create extends boolean | undefined = boolean | undefined,
  ForceCreate extends boolean | undefined = boolean | undefined,
  Orphan extends boolean | undefined = boolean | undefined,
>(
  repo: WorktreeRepo,
  branch: SwitchTarget<T, Create, ForceCreate, Orphan>,
  opts?: SwitchOpts & ExecOpts & { create?: Create; forceCreate?: ForceCreate; orphan?: Orphan },
): Promise<void>;
export async function switchBranch(
  repo: WorktreeRepo,
  branch: string,
  options?: object,
): Promise<void> {
  // TypeScript cannot relate the overload (flag type parameters) to SwitchOpts & ExecOpts.
  const opts = options as (SwitchOpts & ExecOpts) | undefined;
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

  if (opts?.track === 'no') {
    args.push('--no-track');
  } else if (opts?.track) {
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

  if (opts?.recurseSubmodules === 'no') {
    args.push('--no-recurse-submodules');
  } else if (opts?.recurseSubmodules) {
    args.push('--recurse-submodules');
  }

  if (opts?.merge) {
    args.push('--merge');
  }

  if (opts?.conflict !== undefined) {
    args.push(`--conflict=${checkedOptionValue('switch', 'conflict', opts.conflict)}`);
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
