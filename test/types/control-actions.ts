// A control action of a merge, cherry-pick or revert in progress is given alone: Git refuses two.
import * as tg from '../support/api.js';
import type { WorktreeRepo } from '../../src/index.js';
declare const repo: WorktreeRepo;
export async function f(): Promise<void> {
  await tg.cherryPick(repo, { continue: true });
  await tg.revert(repo, { skip: true });
  await tg.merge(repo, { quit: true });
  // @ts-expect-error -- one control action at a time
  await tg.cherryPick(repo, { abort: true, continue: true });
  // @ts-expect-error -- one control action at a time
  await tg.revert(repo, { skip: true, quit: true });
  // @ts-expect-error -- one control action at a time
  await tg.merge(repo, { abort: true, continue: true });
}
