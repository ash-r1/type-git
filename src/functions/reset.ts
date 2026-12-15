import { checkedRevision } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { ResetOpts } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { lfsModeEnv, repoStateOf, type WorktreeRepoHandle } from '../internal/repo-state.js';

/** Modes `reset` turns into `--<mode>`; checked at runtime because the value names an option. */
const RESET_MODES: readonly NonNullable<ResetOpts['mode']>[] = [
  'soft',
  'mixed',
  'hard',
  'merge',
  'keep',
];

export async function reset(
  repo: WorktreeRepoHandle,
  target?: string,
  opts?: ResetOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo);
  const { runner, context } = state;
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

  if (opts?.recurseSubmodules) {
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

  if (target !== undefined) {
    // A trailing separator makes parse_args take the target as a revision even when a path
    // of the same name exists, and it keeps a pathspec file from meeting a command-line path.
    args.push(checkedRevision('reset', 'target', target), '--');
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    env: lfsModeEnv(state),
  });
}
