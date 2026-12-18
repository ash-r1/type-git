import { checkedRevision } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { Commit, LogOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { GIT_LOG_FORMAT, parseGitLog } from '../parsers/index.js';

/**
 * Get commit log
 *
 * Wraps: `git log`
 *
 * @example
 * ```typescript
 * const commits = await git.log(repo, { maxCount: 10 });
 * ```
 */
export async function log(repo: WorktreeRepo, opts?: LogOpts & ExecOpts): Promise<Commit[]> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  validateOptions('log', opts);
  const format = opts?.useMailmap
    ? GIT_LOG_FORMAT.replace('%an', '%aN')
        .replace('%ae', '%aE')
        .replace('%cn', '%cN')
        .replace('%ce', '%cE')
    : GIT_LOG_FORMAT;
  const args = [
    'log',
    '-z',
    '--no-patch',
    '--no-notes',
    '--no-show-signature',
    '--no-color',
    '--encoding=UTF-8',
    `--format=${format}`,
  ];

  if (opts?.maxCount !== undefined) {
    args.push(`-n${opts.maxCount}`);
  }

  if (opts?.skip !== undefined) {
    args.push(`--skip=${opts.skip}`);
  }

  // Date filters (since/after and until/before are aliases)
  if (opts?.since !== undefined) {
    const since = opts.since instanceof Date ? opts.since.toISOString() : opts.since;
    args.push(`--since=${since}`);
  }
  if (opts?.after !== undefined) {
    const after = opts.after instanceof Date ? opts.after.toISOString() : opts.after;
    args.push(`--after=${after}`);
  }

  if (opts?.until !== undefined) {
    const until = opts.until instanceof Date ? opts.until.toISOString() : opts.until;
    args.push(`--until=${until}`);
  }
  if (opts?.before !== undefined) {
    const before = opts.before instanceof Date ? opts.before.toISOString() : opts.before;
    args.push(`--before=${before}`);
  }

  if (opts?.author) {
    args.push(`--author=${opts.author}`);
  }

  if (opts?.grep) {
    args.push(`--grep=${opts.grep}`);
  }

  if (opts?.all) {
    args.push('--all');
  }

  if (opts?.firstParent) {
    args.push('--first-parent');
  }

  // New options

  if (opts?.useMailmap) {
    args.push('--use-mailmap');
  }

  if (opts?.merges) {
    args.push('--merges');
  }

  if (opts?.noMerges) {
    args.push('--no-merges');
  }

  if (opts?.ancestryPath) {
    args.push('--ancestry-path');
  }

  if (opts?.reverse) {
    args.push('--reverse');
  }

  // ref must be placed after all options (positional argument)
  if (opts?.ref !== undefined) {
    args.push(checkedRevision('log', 'ref', opts.ref));
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  const parsed = parseGitLog(result.stdout);

  return parsed.map((p) => ({
    hash: p.hash,
    abbrevHash: p.abbrevHash,
    parents: p.parents,
    author: {
      name: p.authorName,
      email: p.authorEmail,
      timestamp: p.authorTimestamp,
    },
    committer: {
      name: p.committerName,
      email: p.committerEmail,
      timestamp: p.committerTimestamp,
    },
    subject: p.subject,
    body: p.body,
  }));
}
