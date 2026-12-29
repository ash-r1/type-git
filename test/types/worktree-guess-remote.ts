// worktreeAdd() refuses guessRemote: true with branch or forceBranch, in the types as at runtime
// (worktreeAdd.guessRemote-branch): Git ignores --guess-remote there and starts at HEAD.
import * as tg from '../support/api.js';
import type { WorktreeRepo } from '../../src/index.js';
declare const repo: WorktreeRepo;
export async function f(): Promise<void> {
  // @ts-expect-error -- guessRemote with branch
  await tg.worktreeAdd(repo, '../x', { guessRemote: true, branch: 'feature' });
  // @ts-expect-error -- guessRemote with forceBranch
  await tg.worktreeAdd(repo, '../x', { guessRemote: true, forceBranch: 'feature' });
  await tg.worktreeAdd(repo, '../x', { guessRemote: false, branch: 'feature' });
  await tg.worktreeAdd(repo, '../x', { guessRemote: true, commitish: 'origin/feature' });
  await tg.worktreeAdd(repo, '../x', { guessRemote: true, detach: true });
  await tg.worktreeAdd(repo, '../x', { guessRemote: true });
}
