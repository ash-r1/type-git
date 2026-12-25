import { checkedOptionValue } from '../core/operands.js';
import { validateInput, validateOptions } from '../core/option-rules.js';
import type { CommitOpts, CommitResult, WorktreeRepo } from '../core/repo.js';
import { type ExecOpts, GitError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseRecords } from '../parsers/index.js';
import { branchCurrent } from './branch.js';

/**
 * Create a commit
 *
 * Wraps: `git commit`
 *
 * @example
 * ```typescript
 * const result = await git.commit(repo, { message: 'feat: add new feature' });
 * console.log(result.hash);
 * ```
 */
export async function commit(
  repo: WorktreeRepo,
  opts?: CommitOpts & ExecOpts,
): Promise<CommitResult> {
  const { runner, context } = repoStateOf(repo, 'worktree');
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

  if (opts?.gpgSign) {
    args.push('-S');
  }
  if (opts?.noGpgSign) {
    args.push('--no-gpg-sign');
  }

  // New options
  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.verbose) {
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

  if (opts?.trailer) {
    const trailers = Array.isArray(opts.trailer) ? opts.trailer : [opts.trailer];
    for (const trailer of trailers) {
      args.push('--trailer', trailer);
    }
  }

  if (opts?.signoff) {
    args.push('--signoff');
  }

  if (opts?.cleanup) {
    args.push(`--cleanup=${opts.cleanup}`);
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

  if (opts?.untrackedFiles) {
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

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  // Parse commit output
  let hash = '';
  let branch = '';
  let summary = '';
  let filesChanged = 0;
  let insertions = 0;
  let deletions = 0;

  // Get the commit hash
  const hashResult = await runner.runOrThrow(context, ['rev-parse', 'HEAD'], {
    signal: opts?.signal,
  });
  hash = hashResult.stdout.trim();

  branch = (await branchCurrent(repo, opts)) ?? 'HEAD';

  const stats = await runner.runOrThrow(
    context,
    ['diff-tree', '--root', '--no-commit-id', '--numstat', '-r', '-z', '-M', hash],
    opts,
  );
  const records = parseRecords(stats.stdout);
  // biome-ignore lint/style/useForOf: rename records consume two additional paths
  for (let i = 0; i < records.length; i++) {
    const record = records[i]!;
    const match = record.match(/^(\d+|-)\t(\d+|-)\t([\s\S]*)$/);
    if (!match) {
      throw new GitError('ParseError', 'Invalid commit numstat record');
    }
    filesChanged++;
    if (match[1] !== '-') {
      insertions += Number(match[1]);
    }
    if (match[2] !== '-') {
      deletions += Number(match[2]);
    }
    if (match[3] === '') {
      i += 2; // Rename source and destination are separate NUL records.
    }
  }

  // Get subject from log; log.showSignature would print the signature check above it.
  const logResult = await runner.runOrThrow(
    context,
    ['log', '-1', '--no-show-signature', '--format=%s'],
    {
      signal: opts?.signal,
    },
  );
  summary = logResult.stdout.trim();

  return {
    hash,
    branch,
    summary,
    filesChanged,
    insertions,
    deletions,
  };
}
