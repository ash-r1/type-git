import { checkedRevision } from '../core/operands.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf, type WorktreeRepoHandle } from '../internal/repo-state.js';

/**
 * Count the number of commits reachable from a ref
 */
export async function revListCount(
  repo: WorktreeRepoHandle,
  ref?: string,
  opts?: ExecOpts,
): Promise<number> {
  const { runner, context } = repoStateOf(repo);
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
