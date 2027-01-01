import type { CommitLiterals } from '../core/literal-values.js';
import { checkedBooleanOrNo, checkedOptionChoice, checkedOptionValue } from '../core/operands.js';
import { validateInput, validateOptions, validatePathInput } from '../core/option-rules.js';
import type { CommitOpts, CommitOutput, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts, PathspecStdinOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { checkedPathList, pathspecStdin } from './shared.js';

const UNTRACKED_FILES_MODES: readonly string[] = ['no', 'normal', 'all'];

/**
 * Create a commit
 *
 * Wraps: `git commit` (once)
 *
 * Returns what Git printed (`raw`, its standard output). Use `commitEx()` for the new
 * commit's hash, branch, subject and line counts.
 *
 * @example
 * ```typescript
 * await git.commit(repo, { message: 'feat: add new feature' });
 * await git.commit(repo, { message: 'fix: only this file', paths: ['src/a.ts'] });
 * ```
 *
 * A literal `author`, `date` or `fixup` that Git refuses in every repository is a type error (see
 * `CommitLiterals`); a value typed as plain `string` is checked at runtime instead.
 */
export function commit<
  Author extends string | undefined = string | undefined,
  CommitDate extends string | undefined = string | undefined,
  Fixup extends string | undefined = string | undefined,
>(
  repo: WorktreeRepo,
  opts?: CommitOpts & PathspecStdinOpts & ExecOpts & CommitLiterals<Author, CommitDate, Fixup>,
): Promise<CommitOutput>;
export async function commit(
  repo: WorktreeRepo,
  opts?: CommitOpts & PathspecStdinOpts & ExecOpts,
): Promise<CommitOutput> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('commit', opts);
  validateInput('commitPaths', { ...opts }, 'commit');
  const args = ['commit'];

  // Existing options
  // An empty message is forwarded: Git honors `-m ''` (with allowEmptyMessage) instead of
  // opening an editor.
  if (opts?.message !== undefined) {
    args.push('-m', opts.message);
  }

  if (opts?.allowEmpty) {
    args.push('--allow-empty');
  }

  if (opts?.amend) {
    args.push('--amend');
  }

  if (opts?.all) {
    args.push('-a');
  }

  // An empty author is forwarded: Git matches it against existing authors.
  if (opts?.author !== undefined) {
    args.push('--author', opts.author);
  }

  if (opts?.date !== undefined) {
    const date = opts.date instanceof Date ? opts.date.toISOString() : opts.date;
    args.push('--date', checkedOptionValue('commit', 'date', date));
  }

  if (opts?.noVerify) {
    args.push('--no-verify');
  }

  checkedOptionChoice(
    'commit',
    'gpgSign',
    opts?.gpgSign,
    typeof opts?.gpgSign === 'boolean' ||
      (typeof opts?.gpgSign === 'string' && opts.gpgSign !== ''),
    "a boolean, a non-empty key ID or 'no'",
  );
  if (opts?.gpgSign === 'no') {
    args.push('--no-gpg-sign');
  } else if (opts?.gpgSign === true) {
    args.push('-S');
  } else if (typeof opts?.gpgSign === 'string') {
    args.push(`-S${opts.gpgSign}`);
  }
  if (opts?.noGpgSign) {
    args.push('--no-gpg-sign');
  }

  // New options
  if (opts?.quiet) {
    args.push('--quiet');
  }

  checkedBooleanOrNo('commit', 'verbose', opts?.verbose);
  if (opts?.verbose === 'no') {
    args.push('--no-verbose');
  } else if (opts?.verbose) {
    args.push('--verbose');
  }

  if (opts?.file !== undefined) {
    args.push('--file', checkedOptionValue('commit', 'file', opts.file));
  }

  if (opts?.reuseMessage !== undefined) {
    args.push('--reuse-message', checkedOptionValue('commit', 'reuseMessage', opts.reuseMessage));
  }

  if (opts?.fixup !== undefined) {
    args.push('--fixup', checkedOptionValue('commit', 'fixup', opts.fixup));
  }

  if (opts?.squash !== undefined) {
    args.push('--squash', checkedOptionValue('commit', 'squash', opts.squash));
  }

  if (opts?.resetAuthor) {
    args.push('--reset-author');
  }

  if (opts?.trailer !== undefined) {
    const trailers = Array.isArray(opts.trailer) ? opts.trailer : [opts.trailer];
    for (const trailer of trailers) {
      args.push('--trailer', checkedOptionValue('commit', 'trailer', trailer));
    }
  }

  if (opts?.signoff) {
    args.push('--signoff');
  }

  if (opts?.cleanup !== undefined) {
    args.push(`--cleanup=${checkedOptionValue('commit', 'cleanup', opts.cleanup)}`);
  }

  if (opts?.include) {
    args.push('--include');
  }

  if (opts?.only) {
    args.push('--only');
  }

  if (opts?.noPostRewrite) {
    args.push('--no-post-rewrite');
  }

  checkedOptionChoice(
    'commit',
    'untrackedFiles',
    opts?.untrackedFiles,
    UNTRACKED_FILES_MODES.includes(opts?.untrackedFiles as string),
    "'no', 'normal' or 'all'",
  );
  if (opts?.untrackedFiles !== undefined) {
    args.push(`--untracked-files=${opts.untrackedFiles}`);
  }

  if (opts?.pathspecFromFile !== undefined) {
    args.push(`--pathspec-from-file=${opts.pathspecFromFile}`);
    if (opts.pathspecFileNul) {
      args.push('--pathspec-file-nul');
    }
  }

  if (opts?.allowEmptyMessage) {
    args.push('--allow-empty-message');
  }

  const paths = opts?.paths === undefined ? [] : checkedPathList('commit', 'paths', opts.paths);
  if (paths.length > 0) {
    // Every listed path reaches parse_pathspec, which refuses an empty one.
    validatePathInput('commit', [...paths], opts);
    args.push('--', ...paths);
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    stdin: pathspecStdin('commit', opts),
  });
  return { raw: result.stdout };
}
