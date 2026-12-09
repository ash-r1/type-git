import type { RawExecOpts, RawResult } from '../core/types.js';
import { splitRawOpts } from '../impl/raw-opts.js';
import { type RepoHandle, repoStateOf } from '../internal/repo-state.js';

/** Execute a raw Git command without typed argument validation. */
export async function raw(
  repo: RepoHandle,
  argv: string[],
  opts?: RawExecOpts,
): Promise<RawResult> {
  const { runner, context } = repoStateOf(repo);
  const { throwOnNonZero, runOpts } = splitRawOpts(opts);
  return throwOnNonZero
    ? await runner.runOrThrow(context, argv, runOpts)
    : await runner.run(context, argv, runOpts);
}

/**
 * Check if this repository is a worktree repository (has working directory)
 *
 * For WorktreeRepoImpl, this returns the actual state from git.
 */
export async function isWorktree(repo: RepoHandle): Promise<boolean> {
  const { runner, context } = repoStateOf(repo);
  const result = await runner.run(context, ['rev-parse', '--is-inside-work-tree']);
  return result.exitCode === 0 && result.stdout.trim() === 'true';
}

/**
 * Check if this repository is a bare repository (no working directory)
 *
 * For WorktreeRepoImpl, this queries git and returns the actual state.
 */
export async function isBare(repo: RepoHandle): Promise<boolean> {
  const { runner, context } = repoStateOf(repo);
  const result = await runner.run(context, ['rev-parse', '--is-bare-repository']);
  return result.exitCode === 0 && result.stdout.trim() === 'true';
}
