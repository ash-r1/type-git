import type { GitContext } from '../core/context.js';
import type { Repo } from '../core/repo.js';
import type { RawExecOpts, RawResult } from '../core/types.js';
import { splitRawOpts } from '../internal/raw-opts.js';
import { isGitContext, repoStateOf } from '../internal/repo-state.js';
import { rawInContext } from './git/raw.js';

/**
 * Execute a raw git command, in a repository or outside any repository
 *
 * Wraps: `git <argv...>` (with `-C <workdir>` or `--git-dir <gitDir>` for a repository)
 *
 * With a context instead of a repository, Git runs with no repository selected, as for
 * `git --version` or `git config --global`.
 *
 * `argv` is passed to Git unchanged and is not checked, so build it only from trusted values.
 * A word from untrusted input can become an option such as `--upload-pack=<command>`.
 * Send untrusted data through `opts.stdin`, or use the high-level API or strict `command()`,
 * which refuse operands that Git would parse as options. `stdin` is only safe for commands that
 * read it as data (such as `hash-object --stdin`); commands that read it as instructions (such
 * as `fast-import` or `update-ref --stdin`) must not receive untrusted input.
 *
 * A non-zero exit is returned in `exitCode`, not thrown, unless `opts.throwOnNonZero` is
 * `true`; then it throws the same {@link GitError} a typed operation would.
 */
export async function raw(
  target: Repo | GitContext,
  argv: string[],
  opts?: RawExecOpts,
): Promise<RawResult> {
  if (isGitContext(target)) {
    return await rawInContext(target, argv, opts);
  }
  // The call's env goes to the runner as a run option: raw() applies it over all of type-git's
  // own settings.
  const { runner, context } = repoStateOf(target, 'repositoryOrContext');
  const { throwOnNonZero, runOpts } = splitRawOpts(opts);
  return throwOnNonZero
    ? await runner.runOrThrow(context, argv, runOpts)
    : await runner.run(context, argv, runOpts);
}

/**
 * Check if this repository is a worktree repository (has working directory)
 *
 * Wraps: `git rev-parse --is-inside-work-tree`
 *
 * This is a runtime check that queries git to determine the repository type.
 * To pick a function by repository type, narrow the handle with its `kind` field instead;
 * this asks Git, so it also reflects changes made after the repository was opened.
 *
 * @example
 * ```typescript
 * const repo = await git.openAnyRepo(ctx, '/path/to/repo');
 * const insideWorkTree = await git.isWorktree(repo);
 * ```
 */
export async function isWorktree(repo: Repo): Promise<boolean> {
  const { runner, context } = repoStateOf(repo);
  const result = await runner.run(context, ['rev-parse', '--is-inside-work-tree']);
  return result.exitCode === 0 && result.stdout.trim() === 'true';
}

/**
 * Check if this repository is a bare repository (no working directory)
 *
 * Wraps: `git rev-parse --is-bare-repository`
 *
 * This is a runtime check that queries git to determine the repository type.
 * To pick a function by repository type, narrow the handle with its `kind` field instead;
 * this asks Git, so it also reflects changes made after the repository was opened.
 *
 * @example
 * ```typescript
 * const repo = await git.openAnyRepo(ctx, '/path/to/repo');
 * const bare = await git.isBare(repo);
 * ```
 */
export async function isBare(repo: Repo): Promise<boolean> {
  const { runner, context } = repoStateOf(repo);
  const result = await runner.run(context, ['rev-parse', '--is-bare-repository']);
  return result.exitCode === 0 && result.stdout.trim() === 'true';
}
