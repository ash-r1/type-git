import { expectTypeOf } from 'vitest';
import type { RemoteGetUrlOpts, WorktreeRepo } from '../../src/core/repo.js';

// Compile only: these assertions are checked by test:types.
export async function checkMissingLookupTypes(repo: WorktreeRepo): Promise<void> {
  // symbolicRef: the read form may find nothing; the write form returns nothing.
  expectTypeOf(await repo.symbolicRef('HEAD')).toEqualTypeOf<string | undefined>();
  expectTypeOf(await repo.symbolicRef('HEAD', undefined)).toEqualTypeOf<string | undefined>();
  expectTypeOf(await repo.symbolicRef('HEAD', 'refs/heads/main')).toEqualTypeOf<undefined>();
  const maybeRef = undefined as string | undefined;
  expectTypeOf(await repo.symbolicRef('HEAD', maybeRef)).toEqualTypeOf<string | undefined>();

  // remote.getUrl: only allowMissing widens the result.
  expectTypeOf(await repo.remote.getUrl('origin')).toEqualTypeOf<string>();
  expectTypeOf(await repo.remote.getUrl('origin', { push: true })).toEqualTypeOf<string>();
  expectTypeOf(await repo.remote.getUrl('origin', { allowMissing: false })).toEqualTypeOf<string>();
  expectTypeOf(await repo.remote.getUrl('origin', { allowMissing: true })).toEqualTypeOf<
    string | undefined
  >();
  const flag = true as boolean;
  expectTypeOf(await repo.remote.getUrl('origin', { allowMissing: flag })).toEqualTypeOf<
    string | undefined
  >();
  const opts = {} as RemoteGetUrlOpts;
  expectTypeOf(await repo.remote.getUrl('origin', opts)).toEqualTypeOf<string | undefined>();
  // @ts-expect-error allowMissing is a boolean.
  await repo.remote.getUrl('origin', { allowMissing: 'yes' });
}
