// merge() and mergeEx() take no branch, as `git merge` does (Git then merges the upstream).
// An empty refspec is sent, so it needs a remote like any other refspec.
import * as tg from '../support/api.js';
import type { WorktreeRepo } from '../../src/index.js';
declare const repo: WorktreeRepo;
export async function f(): Promise<void> {
  await tg.merge(repo);
  await tg.merge(repo, { ff: 'only' });
  await tg.merge(repo, { abort: true });
  await tg.mergeEx(repo);
  await tg.mergeEx(repo, { squash: true });
  // @ts-expect-error -- no options after an options object
  await tg.merge(repo, {}, {});
  // @ts-expect-error -- an empty refspec is sent, so it needs a remote
  await tg.fetch(repo, { refspec: '' });
  // @ts-expect-error -- an empty refspec is sent, so it needs a remote
  await tg.pull(repo, { refspec: '' });
  await tg.fetch(repo, { remote: 'origin', refspec: '' });
}
