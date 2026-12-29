import type { SwitchTarget } from '../core/literal-values.js';
import {
  checkedBooleanOrNo,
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
 * `''`, an invalid new branch name with `create`, `forceCreate` or `orphan` set to `true`, and
 * with `track` alone a target with no branch name after its first `/` (as in `'main'`).
 * A caller generic over the target passes the type argument explicitly: `switch<string>(...)`.
 */
/**
 * A flag property whose value is inferred into `F`. A flag left out infers nothing and keeps the
 * default `undefined` (known to be unset); with the type arguments given explicitly
 * (`switch<string>(...)`), `F` is that default and the property still takes any boolean.
 */
type Flag<F> = F | ([F] extends [undefined] ? boolean : never);

export function switchBranch<
  T extends string,
  Create extends boolean | undefined = undefined,
  ForceCreate extends boolean | undefined = undefined,
  Orphan extends boolean | undefined = undefined,
  Track extends boolean | 'no' | undefined = undefined,
>(
  repo: WorktreeRepo,
  branch: SwitchTarget<T, Create, ForceCreate, Orphan, Track>,
  opts?: SwitchOpts &
    ExecOpts & {
      create?: Flag<Create>;
      forceCreate?: Flag<ForceCreate>;
      orphan?: Flag<Orphan>;
      track?: Flag<Track>;
    },
): Promise<void>;
export async function switchBranch(
  repo: WorktreeRepo,
  branch: string,
  options?: object,
): Promise<void> {
  // TypeScript cannot relate the overload (flag type parameters) to SwitchOpts & ExecOpts.
  const opts = options as (SwitchOpts & ExecOpts) | undefined;
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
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
  // Read the progress option and callbacks once, so a getter gives the argv and the runner the
  // same values.
  const progress = (opts as { progress?: boolean } | undefined)?.progress;
  const onProgress = opts?.onProgress;
  const onLfsProgress = opts?.onLfsProgress;
  const args = ['switch'];

  if (opts?.discard) {
    args.push('--discard-changes');
  }

  checkedBooleanOrNo('switch', 'track', opts?.track);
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

  // Git reports progress to a pipe only with --progress; an explicit `progress` wins.
  if (progress === true || (progress === undefined && (onProgress || onLfsProgress))) {
    args.push('--progress');
  } else if (progress === false) {
    args.push('--no-progress');
  }

  checkedBooleanOrNo('switch', 'recurseSubmodules', opts?.recurseSubmodules);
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
    onProgress,
    onLfsProgress,
    env: lfsModeEnv(state),
  });
}
