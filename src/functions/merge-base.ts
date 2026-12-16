import { checkedRevision } from '../core/operands.js';
import type { WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { exitCodeAnswer } from './shared.js';

/**
 * Whether `ancestor` is an ancestor of `descendant` (a commit counts as its own ancestor)
 *
 * Wraps: `git merge-base --is-ancestor <ancestor> <descendant>`
 *
 * Git answers with its exit code: 0 is `true` and 1 is `false`. Any other failure, such as a
 * revision that does not resolve to a commit (exit 128) or a cancelled call, throws `GitError`.
 *
 * @example
 * ```typescript
 * if (await plumbing.isAncestor(repo, 'origin/main', 'HEAD')) {
 *   // HEAD already contains origin/main: a fast-forward push is possible
 * }
 * ```
 */
export async function isAncestor(
  repo: WorktreeRepo,
  ancestor: string,
  descendant: string,
  opts?: ExecOpts,
): Promise<boolean> {
  return await exitCodeAnswer(
    repo,
    [
      'merge-base',
      '--is-ancestor',
      checkedRevision('isAncestor', 'ancestor', ancestor),
      checkedRevision('isAncestor', 'descendant', descendant),
    ],
    true,
    opts,
  );
}
