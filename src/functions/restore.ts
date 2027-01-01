import { checkedOptionValue } from '../core/operands.js';
import { validateInput, validateOptions, validatePathInput } from '../core/option-rules.js';
import type { RestoreOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts, PathspecStdinOpts } from '../core/types.js';
import { lfsModeEnv, repoStateOf } from '../internal/repo-state.js';
import { pathspecStdin } from './shared.js';

/**
 * Restore working tree files
 *
 * Wraps: `git restore`
 *
 * @example
 * ```typescript
 * await git.restore(repo, ['file.txt'], { staged: true });
 * await git.restore(repo, ['.'], { source: 'HEAD' });
 * ```
 */
export function restore(
  repo: WorktreeRepo,
  paths: [],
  opts: RestoreOpts & { pathspecFromFile: string } & PathspecStdinOpts & ExecOpts,
): Promise<void>;

export function restore(
  repo: WorktreeRepo,
  paths: string | string[],
  opts?: RestoreOpts & { pathspecFromFile?: undefined; stdin?: undefined } & ExecOpts,
): Promise<void>;

export async function restore(
  repo: WorktreeRepo,
  paths: string | string[],
  opts?: RestoreOpts & PathspecStdinOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validatePathInput('restore', paths, opts);
  validateInput(
    'restorePaths',
    {
      paths: Array.isArray(paths) ? paths : [paths],
      pathspecFromFile: opts?.pathspecFromFile,
      source: opts?.source,
    },
    'restore',
  );
  validateOptions('restore', opts);
  const args = ['restore'];

  if (opts?.staged) {
    args.push('--staged');
  }

  if (opts?.worktree) {
    args.push('--worktree');
  }

  if (opts?.source !== undefined) {
    args.push('--source', checkedOptionValue('restore', 'source', opts.source));
  }

  if (opts?.ours) {
    args.push('--ours');
  }
  if (opts?.theirs) {
    args.push('--theirs');
  }

  // New options
  if (opts?.ignoreUnmerged) {
    args.push('--ignore-unmerged');
  }

  if (opts?.overlay === true) {
    args.push('--overlay');
  } else if (opts?.overlay === false) {
    args.push('--no-overlay');
  }

  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.recurseSubmodules === true) {
    args.push('--recurse-submodules');
  } else if (opts?.recurseSubmodules === false) {
    args.push('--no-recurse-submodules');
  }

  // Git reports a delayed filter's progress only to a terminal, or with --progress;
  // `progress: false` still wins.
  // Read the option and each callback once, so a getter gives the argv and the runner the same
  // values.
  const progress = opts?.progress;
  const onProgress = opts?.onProgress;
  const onLfsProgress = opts?.onLfsProgress;
  if (progress === true || (progress === undefined && (onProgress || onLfsProgress))) {
    args.push('--progress');
  } else if (progress === false) {
    args.push('--no-progress');
  }

  if (opts?.merge) {
    args.push('--merge');
  }

  if (opts?.conflict !== undefined) {
    args.push('--conflict', checkedOptionValue('restore', 'conflict', opts.conflict));
  }

  if (opts?.ignoreSkipWorktreeBits) {
    args.push('--ignore-skip-worktree-bits');
  }

  if (opts?.pathspecFromFile !== undefined) {
    args.push('--pathspec-from-file', opts.pathspecFromFile);
    if (opts.pathspecFileNul) {
      args.push('--pathspec-file-nul');
    }
  }

  const pathList = Array.isArray(paths) ? paths : [paths];
  args.push('--', ...pathList);

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    stdin: pathspecStdin('restore', opts),
    onProgress,
    onLfsProgress,
    env: lfsModeEnv(state),
  });
}
