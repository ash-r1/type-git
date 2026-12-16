import * as tg from '../support/api.js';
import { expectTypeOf } from 'vitest';
import type { RemoteGetUrlOpts, WorktreeRepo } from '../../src/core/repo.js';

// Compile only: these assertions are checked by test:types.
export async function checkMissingLookupTypes(repo: WorktreeRepo): Promise<void> {
  // symbolicRef: the read form may find nothing; the write form returns nothing.
  expectTypeOf(await tg.symbolicRef(repo, 'HEAD')).toEqualTypeOf<string | undefined>();
  expectTypeOf(await tg.symbolicRef(repo, 'HEAD', undefined)).toEqualTypeOf<string | undefined>();
  expectTypeOf(await tg.symbolicRef(repo, 'HEAD', 'refs/heads/main')).toEqualTypeOf<undefined>();
  const maybeRef = undefined as string | undefined;
  expectTypeOf(await tg.symbolicRef(repo, 'HEAD', maybeRef)).toEqualTypeOf<string | undefined>();

  // remote.getUrl: only allowMissing widens the result.
  expectTypeOf(await tg.remoteGetUrl(repo, 'origin')).toEqualTypeOf<string>();
  expectTypeOf(await tg.remoteGetUrl(repo, 'origin', { push: true })).toEqualTypeOf<string>();
  expectTypeOf(await tg.remoteGetUrl(repo, 'origin', { allowMissing: false })).toEqualTypeOf<string>();
  expectTypeOf(await tg.remoteGetUrl(repo, 'origin', { allowMissing: true })).toEqualTypeOf<
    string | undefined
  >();
  const flag = true as boolean;
  expectTypeOf(await tg.remoteGetUrl(repo, 'origin', { allowMissing: flag })).toEqualTypeOf<
    string | undefined
  >();
  const opts = {} as RemoteGetUrlOpts;
  expectTypeOf(await tg.remoteGetUrl(repo, 'origin', opts)).toEqualTypeOf<string | undefined>();
  // @ts-expect-error allowMissing is a boolean.
  await tg.remoteGetUrl(repo, 'origin', { allowMissing: 'yes' });
}
