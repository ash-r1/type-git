import type { GitContext } from '../../src/core/context.js';
import * as tg from '../support/api.js';
import { expectTypeOf } from 'vitest';
import type { BareRepo, WorktreeRepo } from '../../src/core/repo.js';

// Compile only: these assertions and expected errors are checked by test:types.
export async function checkRepositoryTypes(git: GitContext): Promise<void> {
  expectTypeOf(await tg.init(git, '/path')).toEqualTypeOf<WorktreeRepo>();
  expectTypeOf(await tg.init(git, '/path', { bare: true })).toEqualTypeOf<BareRepo>();
  expectTypeOf(await tg.clone(git, 'url', '/path')).toEqualTypeOf<WorktreeRepo>();
  expectTypeOf(await tg.clone(git, 'url', '/path', { bare: true })).toEqualTypeOf<BareRepo>();
  expectTypeOf(await tg.clone(git, 'url', '/path', { mirror: true })).toEqualTypeOf<BareRepo>();
  expectTypeOf(await tg.openRepo(git, '/path')).toEqualTypeOf<WorktreeRepo>();
  expectTypeOf(await tg.openBareRepo(git, '/path')).toEqualTypeOf<BareRepo>();

  const repo = await tg.openAnyRepo(git, '/path');
  expectTypeOf(repo).toEqualTypeOf<WorktreeRepo | BareRepo>();
  if ('workdir' in repo) {
    expectTypeOf(repo).toEqualTypeOf<WorktreeRepo>();
  } else {
    expectTypeOf(repo).toEqualTypeOf<BareRepo>();
  }

  const bare = await tg.init(git, '/path', { bare: true });
  // @ts-expect-error Bare repositories do not expose a working directory.
  bare.workdir;
  // @ts-expect-error Status requires a working tree.
  await tg.status(bare);
  // @ts-expect-error Staging files requires a working tree.
  await tg.add(bare, 'file.txt');
  // @ts-expect-error Repository operations are unavailable on the Git factory.
  await tg.status(git);
}
