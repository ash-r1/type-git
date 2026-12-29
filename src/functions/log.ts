import { checkedRevision } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { Commit, LogOpts, Repo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { GIT_LOG_FORMAT, parseFullDecorations, parseGitLogWithExtras } from '../parsers/index.js';
import { checkedPathList } from './shared.js';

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
export async function log(repo: Repo, opts?: LogOpts & ExecOpts): Promise<Commit[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('log', opts);
  const base = opts?.useMailmap
    ? GIT_LOG_FORMAT.replace('%an', '%aN')
        .replace('%ae', '%aE')
        .replace('%cn', '%cN')
        .replace('%ce', '%cE')
    : GIT_LOG_FORMAT;
  // Extra fields follow the fixed ones in this order: %D (decorations), then %S (source).
  const decorate = opts?.decorate === true;
  const source = opts?.source === true;
  const format = `${base}${decorate ? '%x00%D' : ''}${source ? '%x00%S' : ''}`;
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

  if (decorate) {
    // Full names keep `%D` unambiguous: every ref starts with `refs/`, so the markers `HEAD`,
    // `grafted` and `replaced` cannot be mistaken for a branch of the same name.
    args.push('--decorate=full');
    for (const pattern of patterns('decorateRefs', opts)) {
      args.push(`--decorate-refs=${pattern}`);
    }
    for (const pattern of patterns('decorateRefsExclude', opts)) {
      args.push(`--decorate-refs-exclude=${pattern}`);
    }
  }

  if (source) {
    args.push('--source');
  }

  // ref must be placed after all options (positional argument)
  if (opts?.ref !== undefined) {
    args.push(checkedRevision('log', 'ref', opts.ref));
  }

  // A string spread here would become one path per character.
  const paths = opts?.paths === undefined ? [] : checkedPathList('log', 'paths', opts.paths);
  // The separator also comes after a ref with no paths, so Git reads the ref as a revision even
  // when a file of the same name exists, instead of filtering by that file.
  if (paths.length > 0 || opts?.ref !== undefined) {
    args.push('--', ...paths);
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  const parsed = parseGitLogWithExtras(result.stdout, Number(decorate) + Number(source));

  return parsed.map(({ commit: p, extras }) => ({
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
    ...(decorate ? { decorations: parseFullDecorations(extras[0]!) } : {}),
    ...(source ? { source: extras[decorate ? 1 : 0]! } : {}),
  }));
}

function patterns(key: 'decorateRefs' | 'decorateRefsExclude', opts?: LogOpts): string[] {
  const value = opts?.[key];
  const list = value === undefined ? [] : typeof value === 'string' ? [value] : value;
  if (list.some((pattern) => pattern === '')) {
    // Git reads an empty pattern as the prefix `refs`, which matches every ref but HEAD.
    throw new GitArgumentError(`log: ${key} patterns must not be empty`);
  }
  return list;
}
