// fetch() and pull() refuse a depth with a shallowSince or shallowExclude they send, in the types
// as at runtime (fetch/pull.depth-shallow-since-exclude). An empty shallowSince is not sent.
import * as tg from '../support/api.js';
import type { WorktreeRepo } from '../../src/index.js';
declare const repo: WorktreeRepo;
export async function f(): Promise<void> {
  // @ts-expect-error -- depth with a shallowSince string
  await tg.fetch(repo, { depth: 1, shallowSince: '2000-01-01' });
  // @ts-expect-error -- depth with a shallowSince Date
  await tg.fetch(repo, { depth: 1, shallowSince: new Date(0) });
  // @ts-expect-error -- unshallow with a shallowSince Date
  await tg.pull(repo, { unshallow: true, shallowSince: new Date(0) });
  await tg.fetch(repo, { depth: 1, shallowSince: '' });
  await tg.pull(repo, { depth: 1, shallowSince: '' });
  await tg.fetch(repo, { shallowSince: new Date(0) });
}
