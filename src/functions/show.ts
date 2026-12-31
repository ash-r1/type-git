import type { NonEmptyRevision } from '../core/literal-values.js';
import { checkedBooleanOrNo, checkedOptionChoice, checkedRevision } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { Repo, ShowBytes, ShowOpts } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { whitespaceArgs } from './shared.js';

const DIFF_MERGES = [
  'off',
  'on',
  'first-parent',
  'separate',
  'combined',
  'dense-combined',
  'remerge',
  // Git's short names
  'none',
  '1',
  'm',
  'c',
  'cc',
  'r',
];

/**
 * Show various types of objects
 *
 * Wraps: `git -c diff.relative=false show --no-color [...]`
 *
 * The diff of a commit lists paths from the top of the working tree, changes outside the
 * handle's directory included, whatever `diff.relative` says.
 *
 * Returns Git's output as text (UTF-8). With `bytes: true` it returns the bytes instead, as
 * `git show HEAD:file > file` writes them: use it for a file that is not UTF-8 text, which text
 * would corrupt.
 *
 * @example
 * ```typescript
 * const content = await git.show(repo, 'HEAD:README.md');
 * const commitInfo = await git.show(repo, 'abc123');
 * const image = await git.show(repo, 'HEAD:logo.png', { bytes: true }); // Uint8Array
 * ```
 */
export function show<O extends string>(
  repo: Repo,
  object: NonEmptyRevision<O>,
  opts: ShowOpts & ShowBytes & ExecOpts,
): Promise<Uint8Array>;
export function show<O extends string>(
  repo: Repo,
  object: NonEmptyRevision<O>,
  opts?: ShowOpts & { bytes?: false | undefined } & ExecOpts,
): Promise<string>;
export function show<O extends string>(
  repo: Repo,
  object: NonEmptyRevision<O>,
  opts?: ShowOpts & { bytes?: boolean | undefined } & ExecOpts,
): Promise<string | Uint8Array>;
export async function show(
  repo: Repo,
  object: string,
  allOpts?: ShowOpts & { bytes?: boolean | undefined } & ExecOpts,
): Promise<string | Uint8Array> {
  const { bytes, ...opts } = allOpts ?? {};
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('show', opts as ShowOpts);
  checkedOptionChoice('show', 'bytes', bytes, typeof bytes === 'boolean', 'a boolean');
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

  if (opts?.diffFilter !== undefined) {
    args.push(`--diff-filter=${opts.diffFilter}`);
  }

  if (opts?.numstat) {
    args.push('--numstat');
  }

  if (opts?.ignoreWhitespace) {
    args.push('-w');
  }

  args.push(...whitespaceArgs('show', opts));

  if (opts?.firstParent) {
    args.push('--first-parent');
  }

  checkedOptionChoice(
    'show',
    'diffMerges',
    opts?.diffMerges,
    DIFF_MERGES.includes(opts?.diffMerges as string),
    "'off', 'on', 'first-parent', 'separate', 'combined', 'dense-combined', 'remerge' or a short name",
  );
  if (opts?.diffMerges !== undefined) {
    args.push(`--diff-merges=${opts.diffMerges}`);
  }

  // Git reads an empty object as neither a revision nor a path, in every repository.
  // The separator makes Git read the object as a revision even when a file of the same name
  // exists; without it Git would show HEAD limited to that file.
  args.push(checkedRevision('show', 'object', object), '--');

  if (bytes) {
    const result = await runner.runBytes(context, args, { signal: opts?.signal });
    // An error carries what Git printed to stdout as text.
    runner.checkResult(context, args, result);
    return result.stdout;
  }
  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}
