import * as tg from '../support/api.js';
import { expectTypeOf } from 'vitest';
import type { WorktreeRepo } from '../../src/core/repo.js';

// Compile only: these assertions and expected errors are checked by test:types.
export async function checkExitCodeAnswerTypes(repo: WorktreeRepo): Promise<void> {
  expectTypeOf(await tg.isAncestor(repo, 'main', 'HEAD')).toEqualTypeOf<boolean>();
  expectTypeOf(await tg.refExists(repo, 'refs/heads/main')).toEqualTypeOf<boolean>();
  expectTypeOf(await tg.checkIgnore(repo, ['dist/app.js'])).toEqualTypeOf<string[]>();
  expectTypeOf(await tg.checkIgnore(repo, [], { noIndex: true })).toEqualTypeOf<string[]>();
  expectTypeOf(await tg.hasDiff(repo)).toEqualTypeOf<boolean>();
  expectTypeOf(
    await tg.hasDiff(repo, 'HEAD', { staged: true, ignoreWhitespace: true, paths: ['src'] }),
  ).toEqualTypeOf<boolean>();

  // @ts-expect-error An empty literal target is refused, as for diff().
  await tg.hasDiff(repo, '');
  // @ts-expect-error hasDiff takes only the comparison options.
  await tg.hasDiff(repo, undefined, { stat: true });
  const readonlyPaths: readonly string[] = ['a', 'b'];
  expectTypeOf(await tg.checkIgnore(repo, readonlyPaths)).toEqualTypeOf<string[]>();
  // @ts-expect-error noIndex is a boolean.
  await tg.checkIgnore(repo, [], { noIndex: 'yes' });
  // @ts-expect-error paths is an array.
  await tg.checkIgnore(repo, 'dist/app.js');
}
