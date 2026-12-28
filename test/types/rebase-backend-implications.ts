// rebase() refuses an apply option next to an option that implies the merge backend, in the types
// as at runtime (rebase.apply-root-without-onto and the rules after it).
import * as tg from '../support/api.js';
import type { WorktreeRepo } from '../../src/index.js';
declare const repo: WorktreeRepo;
export async function f(): Promise<void> {
  // @ts-expect-error -- root without onto
  await tg.rebase(repo, { apply: true, root: true });
  await tg.rebase(repo, { apply: true, root: true, onto: 'main' });
  // @ts-expect-error -- reapply without keepBase
  await tg.rebase(repo, { whitespace: 'fix', reapplyCherryPicks: false, upstream: 'main' });
  await tg.rebase(repo, { whitespace: 'fix', reapplyCherryPicks: true, keepBase: true, upstream: 'main' });
  // @ts-expect-error -- ignoreWhitespace without apply
  await tg.rebase(repo, { whitespace: 'fix', ignoreWhitespace: true, upstream: 'main' });
  await tg.rebase(repo, { apply: true, whitespace: 'fix', ignoreWhitespace: true, upstream: 'main' });
  await tg.rebase(repo, { root: true, reapplyCherryPicks: true, ignoreWhitespace: true });
}
