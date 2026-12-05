import { expectTypeOf } from 'vitest';
import type { WorktreeRepo } from '../../src/core/repo.js';

// Compile only: these assertions and expected errors are checked by test:types.
export async function checkExitCodeAnswerTypes(repo: WorktreeRepo): Promise<void> {
  expectTypeOf(await repo.isAncestor('main', 'HEAD')).toEqualTypeOf<boolean>();
  expectTypeOf(await repo.refExists('refs/heads/main')).toEqualTypeOf<boolean>();
  expectTypeOf(await repo.checkIgnore(['dist/app.js'])).toEqualTypeOf<string[]>();
  expectTypeOf(await repo.checkIgnore([], { noIndex: true })).toEqualTypeOf<string[]>();
  expectTypeOf(await repo.hasDiff()).toEqualTypeOf<boolean>();
  expectTypeOf(
    await repo.hasDiff('HEAD', { staged: true, ignoreWhitespace: true, paths: ['src'] }),
  ).toEqualTypeOf<boolean>();

  // @ts-expect-error An empty literal target is refused, as for diff().
  await repo.hasDiff('');
  // @ts-expect-error hasDiff takes only the comparison options.
  await repo.hasDiff(undefined, { stat: true });
  const readonlyPaths: readonly string[] = ['a', 'b'];
  expectTypeOf(await repo.checkIgnore(readonlyPaths)).toEqualTypeOf<string[]>();
  // @ts-expect-error noIndex is a boolean.
  await repo.checkIgnore([], { noIndex: 'yes' });
  // @ts-expect-error paths is an array.
  await repo.checkIgnore('dist/app.js');
}
