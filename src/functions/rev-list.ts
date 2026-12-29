import { checkedRevision } from '../core/operands.js';
import type { Repo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

/**
 * Count the number of commits reachable from a ref
 *
 * Wraps: `git rev-list --count <ref> --`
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

  // The separator makes Git read the ref (or HEAD) as a revision even when a file of the same
  // name exists.
  args.push(ref === undefined ? 'HEAD' : checkedRevision('revListCount', 'ref', ref), '--');

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return Number.parseInt(result.stdout.trim(), 10);
}
