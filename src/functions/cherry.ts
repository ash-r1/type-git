import { checkedRevision } from '../core/operands.js';
import type { CherryEntry, Repo } from '../core/repo.js';
import { type ExecOpts, GitError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

/**
 * Find the commits on `head` whose change is not yet in `upstream`
 *
 * Wraps: `git cherry <upstream> [<head> [<limit>]]`
 *
 * Lists the commits in `limit..head` (or `upstream..head`), oldest first, each marked by whether
 * `upstream` already holds an equivalent change (same patch id, such as a cherry-pick or a
 * rebased copy). `head` defaults to `HEAD`.
 *
 * @example
 * ```typescript
 * const pending = (await cherry(repo, 'origin/main')).filter((c) => !c.upstreamHasEquivalent);
 * ```
 */
export async function cherry(
  repo: Repo,
  upstream: string,
  opts?: { head?: string | undefined; limit?: string | undefined } & ExecOpts,
): Promise<CherryEntry[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['cherry', checkedRevision('cherry', 'upstream', upstream)];
  if (opts?.limit !== undefined && opts.head === undefined) {
    args.push('HEAD');
  }
  if (opts?.head !== undefined) {
    args.push(checkedRevision('cherry', 'head', opts.head));
  }
  if (opts?.limit !== undefined) {
    args.push(checkedRevision('cherry', 'limit', opts.limit));
  }
  const result = await runner.runOrThrow(context, args, { signal: opts?.signal });
  const entries: CherryEntry[] = [];
  for (const line of result.stdout.split('\n')) {
    if (line === '') {
      continue;
    }
    const match = /^([+-]) ([0-9a-f]{40}|[0-9a-f]{64})$/.exec(line);
    if (!match) {
      throw new GitError('ParseError', `cherry: unexpected line ${JSON.stringify(line)}`, {
        argv: ['git', ...args],
        stdout: result.stdout,
        stderr: result.stderr,
      });
    }
    entries.push({ hash: match[2] as string, upstreamHasEquivalent: match[1] === '-' });
  }
  return entries;
}
