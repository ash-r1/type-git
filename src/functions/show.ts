import type { NonEmptyRevision } from '../core/literal-values.js';
import { checkedBooleanOrNo, checkedOptionChoice, checkedRevision } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { Repo, ShowOpts } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

/**
 * Show various types of objects
 *
 * Wraps: `git -c diff.relative=false show --no-color [...]`
 *
 * The diff of a commit lists paths from the top of the working tree, changes outside the
 * handle's directory included, whatever `diff.relative` says.
 *
 * @example
 * ```typescript
 * const content = await git.show(repo, 'HEAD:README.md');
 * const commitInfo = await git.show(repo, 'abc123');
 * ```
 */
export function show<O extends string>(
  repo: Repo,
  object: NonEmptyRevision<O>,
  opts?: ShowOpts & ExecOpts,
): Promise<string>;
export async function show(
  repo: Repo,
  object: string,
  opts?: ShowOpts & ExecOpts,
): Promise<string> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('show', opts);
  // --no-color: color.ui=always (or color.diff) in the user's config would add escape codes.
  // diff.relative=false: from a subdirectory handle, diff.relative=true would leave out the
  // changes outside it and shorten the paths.
  const args = ['-c', 'diff.relative=false', 'show', '--no-color'];

  if (opts?.stat) {
    args.push('--stat');
  }

  if (opts?.nameOnly) {
    args.push('--name-only');
  }

  if (opts?.nameStatus) {
    args.push('--name-status');
  }

  if (opts?.format !== undefined) {
    args.push(`--format=${opts.format}`);
  }

  // New options
  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.source) {
    args.push('--source');
  }

  checkedBooleanOrNo('show', 'useMailmap', opts?.useMailmap);
  if (opts?.useMailmap === 'no') {
    args.push('--no-use-mailmap');
  } else if (opts?.useMailmap) {
    args.push('--use-mailmap');
  }

  if (opts?.decorateRefs !== undefined) {
    args.push('--decorate-refs', opts.decorateRefs);
  }

  if (opts?.decorateRefsExclude !== undefined) {
    args.push('--decorate-refs-exclude', opts.decorateRefsExclude);
  }

  checkedOptionChoice(
    'show',
    'decorate',
    opts?.decorate,
    ['short', 'full', 'auto', 'no'].includes(opts?.decorate as string),
    "'short', 'full', 'auto' or 'no'",
  );
  if (opts?.decorate !== undefined) {
    args.push(`--decorate=${opts.decorate}`);
  }

  // Git reads an empty object as neither a revision nor a path, in every repository.
  // The separator makes Git read the object as a revision even when a file of the same name
  // exists; without it Git would show HEAD limited to that file.
  args.push(checkedRevision('show', 'object', object), '--');

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}
