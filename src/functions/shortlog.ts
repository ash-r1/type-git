import { checkedOptionValue, checkedRevision } from '../core/operands.js';
import type { Repo, ShortlogEntry, ShortlogOpts } from '../core/repo.js';
import { type ExecOpts, GitError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { checkedPathList } from './shared.js';

function list(value: string | readonly string[] | undefined): readonly string[] {
  return typeof value === 'string' ? [value] : (value ?? []);
}

/** Parse `git shortlog --summary` output (with or without `--email`). */
export function parseShortlog(stdout: string, email: boolean): ShortlogEntry[] {
  const entries: ShortlogEntry[] = [];
  for (const line of stdout.split('\n')) {
    if (line === '') {
      continue;
    }
    const match = /^ *(\d+)\t(.*)$/s.exec(line);
    if (!match) {
      throw new GitError('ParseError', `shortlog: unexpected line ${JSON.stringify(line)}`);
    }
    const count = Number(match[1]);
    const who = match[2] as string;
    if (!email) {
      entries.push({ name: who, count });
      continue;
    }
    const withEmail = /^(.*?) ?<([^<>]*)>$/s.exec(who);
    if (!withEmail) {
      throw new GitError('ParseError', `shortlog: no email in ${JSON.stringify(line)}`);
    }
    entries.push({ name: withEmail[1] as string, email: withEmail[2] as string, count });
  }
  return entries;
}

/**
 * Count commits per author (or committer)
 *
 * Wraps: `git shortlog --summary [--email] [--numbered] [--committer] [--no-merges]
 * [--since=<date>] [--until=<date>] --encoding=UTF-8 <rev>... -- [<path>...]`
 *
 * Names and emails are the ones `.mailmap` maps them to, as Git always applies it here. The
 * order is Git's: by name, or with `numbered` by count (most first).
 *
 * @example
 * ```typescript
 * const authors = await shortlog(repo, { numbered: true, email: true });
 * // [{ name: 'Ann', email: 'ann@example.com', count: 42 }, ...]
 * ```
 */
export async function shortlog(
  repo: Repo,
  opts?: ShortlogOpts & ExecOpts,
): Promise<ShortlogEntry[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  // Revisions are always given: without one, shortlog reads a log from standard input.
  const revs = list(opts?.revs);
  // Read once: the output is parsed under the options the arguments were built from.
  const email = opts?.email === true;
  const args = ['shortlog', '--summary', '--encoding=UTF-8'];
  if (email) {
    args.push('--email');
  }
  if (opts?.numbered) {
    args.push('--numbered');
  }
  if (opts?.committer) {
    args.push('--committer');
  }
  if (opts?.noMerges) {
    args.push('--no-merges');
  }
  if (opts?.since !== undefined) {
    args.push(`--since=${checkedOptionValue('shortlog', 'since', opts.since)}`);
  }
  if (opts?.until !== undefined) {
    args.push(`--until=${checkedOptionValue('shortlog', 'until', opts.until)}`);
  }
  if (revs.length === 0) {
    args.push('HEAD');
  }
  for (const rev of revs) {
    args.push(checkedRevision('shortlog', 'revs', rev));
  }
  args.push('--', ...checkedPathList('shortlog', 'paths', list(opts?.paths)));
  const result = await runner.runOrThrow(context, args, { signal: opts?.signal });
  try {
    return parseShortlog(result.stdout, email);
  } catch (error) {
    if (error instanceof GitError) {
      throw new GitError(error.kind, error.message, {
        argv: ['git', ...args],
        stdout: result.stdout,
        stderr: result.stderr,
      });
    }
    throw error;
  }
}
