import { checkedRevision } from '../core/operands.js';
import type { WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { exitCodeAnswer } from './shared.js';

/**
 * Whether a ref exists
 *
 * Wraps: `git show-ref --verify --quiet <ref>`
 *
 * `ref` is a full ref name such as `refs/heads/main` or `HEAD`; a short name such as `main`
 * is not expanded and returns `false`. A symbolic ref whose target does not exist also returns
 * `false`. Git answers with its exit code (1 when the ref is missing); any other failure, or a
 * cancelled call, throws `GitError`.
 * Other root refs such as `ORIG_HEAD` or `FETCH_HEAD` are pseudorefs: older Git returns `false`
 * for them even when they exist, so read those with `revParse` instead.
 *
 * @example
 * ```typescript
 * const hasMain = await plumbing.refExists(repo, 'refs/heads/main');
 * ```
 */
export async function refExists(
  repo: WorktreeRepo,
  ref: string,
  opts?: ExecOpts,
): Promise<boolean> {
  return await exitCodeAnswer(
    repo,
    ['show-ref', '--verify', '--quiet', checkedRevision('refExists', 'ref', ref)],
    true,
    opts,
  );
}
