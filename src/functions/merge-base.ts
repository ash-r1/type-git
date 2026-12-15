import { checkedRevision } from '../core/operands.js';
import type { ExecOpts } from '../core/types.js';
import type { WorktreeRepoHandle } from '../internal/repo-state.js';
import { exitCodeAnswer } from './shared.js';

export async function isAncestor(
  repo: WorktreeRepoHandle,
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
