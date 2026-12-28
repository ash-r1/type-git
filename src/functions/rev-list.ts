import { checkedRevision } from '../core/operands.js';
import type { Repo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

/**
 * Count the number of commits reachable from a ref
 *
 * Wraps: `git rev-list --count`
 *
 * @example
 * ```typescript
 * const count = await plumbing.revListCount(repo, 'HEAD');
 * const featureCommits = await plumbing.revListCount(repo, 'main..feature');
 * ```
 */
export async function revListCount(repo: Repo, ref?: string, opts?: ExecOpts): Promise<number> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['rev-list', '--count'];

  if (ref !== undefined) {
    args.push(checkedRevision('revListCount', 'ref', ref));
  } else {
    args.push('HEAD');
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return Number.parseInt(result.stdout.trim(), 10);
}
