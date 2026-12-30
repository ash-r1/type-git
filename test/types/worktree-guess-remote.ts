// worktreeAdd() passes guessRemote with branch or forceBranch to Git, which ignores
// --guess-remote there and starts at HEAD.
import * as tg from '../support/api.js';
import type { WorktreeRepo } from '../../src/index.js';
declare const repo: WorktreeRepo;
export async function f(): Promise<void> {
  await tg.worktreeAdd(repo, '../x', { guessRemote: true, branch: 'feature' });
  await tg.worktreeAdd(repo, '../x', { guessRemote: true, forceBranch: 'feature' });
  await tg.worktreeAdd(repo, '../x', { guessRemote: false, branch: 'feature' });
  await tg.worktreeAdd(repo, '../x', { guessRemote: true, commitish: 'origin/feature' });
  await tg.worktreeAdd(repo, '../x', { guessRemote: true, detach: true });
  await tg.worktreeAdd(repo, '../x', { guessRemote: true });
}
