import type { GitContext } from '../../src/core/context.js';
import * as tg from '../support/api.js';
import type { BareRepo, WorktreeRepo } from '../../src/core/repo.js';
export async function rawStdin(git: GitContext, repo: WorktreeRepo, bare: BareRepo): Promise<void> {
  await tg.raw(git, ['hash-object', '--stdin'], { stdin: 'text' });
  await tg.raw(repo, ['hash-object', '--stdin'], { stdin: new Uint8Array([1]) });
  await tg.raw(bare, ['hash-object', '--stdin'], { stdin: 'text', env: { GIT_TRACE: '0' } });
  // @ts-expect-error stdin takes a string or Uint8Array
  await tg.raw(git, ['hash-object', '--stdin'], { stdin: 1 });
}
