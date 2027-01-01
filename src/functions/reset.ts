import { checkedBooleanOrNo, checkedRevision } from '../core/operands.js';
import { validateOptions, validatePathInput } from '../core/option-rules.js';
import type { ResetOpts, WorktreeRepo } from '../core/repo.js';
import {
  type ExecOpts,
  GitArgumentError,
  type NonEmptyOperand,
  type PathspecStdinOpts,
} from '../core/types.js';
import { lfsModeEnv, repoStateOf } from '../internal/repo-state.js';
import { checkedPathList, pathspecStdin } from './shared.js';

/** Modes `reset` turns into `--<mode>`; checked at runtime because the value names an option. */
const RESET_MODES: readonly NonNullable<ResetOpts['mode']>[] = [
  'soft',
  'mixed',
  'hard',
  'merge',
  'keep',
];

/**
 * Reset current HEAD to the specified state
 *
 * Wraps: `git reset`
 *
 * @example
 * ```typescript
 * await git.reset(repo, 'HEAD~1', { mode: 'hard' });
 * await git.reset(repo, undefined, { mode: 'soft' });
 * await git.reset(repo, undefined, { paths: ['src/a.ts'] }); // git reset -- src/a.ts
 * ```
 *
 * Leaving `target` out runs `git reset` (HEAD). An empty `target` is refused, as Git refuses
 * `git reset ''`: the literal `''` is a type error and an empty string value throws
 * `GitArgumentError` before Git runs. A caller generic over the target type (`<S extends
 * string>`) compiles like a plain `string`.
 */
export function reset<T extends string>(
  repo: WorktreeRepo,
  target?: NonEmptyOperand<T>,
  opts?: ResetOpts & PathspecStdinOpts & ExecOpts,
): Promise<void>;
export async function reset(
  repo: WorktreeRepo,
  target?: string,
  opts?: ResetOpts & PathspecStdinOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('reset', opts);
  const args = ['reset'];

  // Existing options
  if (opts?.mode !== undefined) {
    if (!RESET_MODES.includes(opts.mode)) {
      throw new GitArgumentError(
        `reset: mode must be one of ${RESET_MODES.join(', ')} (got ${typeof opts.mode === 'string' ? JSON.stringify(opts.mode) : typeof opts.mode})`,
      );
    }
    args.push(`--${opts.mode}`);
  }

  // New options
  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.noRefresh) {
    args.push('--no-refresh');
  }

  checkedBooleanOrNo('reset', 'recurseSubmodules', opts?.recurseSubmodules);
  if (opts?.recurseSubmodules === 'no') {
    args.push('--no-recurse-submodules');
  } else if (opts?.recurseSubmodules) {
    args.push('--recurse-submodules');
  }

  if (opts?.intentToAdd) {
    args.push('--intent-to-add');
  }

  if (opts?.pathspecFromFile !== undefined) {
    args.push(`--pathspec-from-file=${opts.pathspecFromFile}`);
    if (opts.pathspecFileNul) {
      args.push('--pathspec-file-nul');
    }
  }

  const paths = opts?.paths === undefined ? [] : checkedPathList('reset', 'paths', opts.paths);
  if (paths.length > 0) {
    // Every listed path reaches parse_pathspec, which refuses an empty one.
    validatePathInput('reset', [...paths], opts);
  }

  if (target !== undefined) {
    // A trailing separator makes parse_args take the target as a revision even when a path
    // of the same name exists, and it keeps a pathspec file from meeting a command-line path.
    args.push(checkedRevision('reset', 'target', target));
  }
  if (target !== undefined || paths.length > 0) {
    args.push('--', ...paths);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    stdin: pathspecStdin('reset', opts),
    env: lfsModeEnv(state),
  });
}
