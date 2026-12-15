import { checkedRevision } from '../core/operands.js';
import type { ExecOpts } from '../core/types.js';
import type { WorktreeRepoHandle } from '../internal/repo-state.js';
import { exitCodeAnswer } from './shared.js';

export async function refExists(
  repo: WorktreeRepoHandle,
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
