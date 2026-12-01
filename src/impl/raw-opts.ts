/** Shared handling of `raw()` options across `Git`, `WorktreeRepo`, and `BareRepo`. */

import type { CommandExecOpts, RawExecOpts } from '../core/types.js';
import { GitArgumentError } from '../core/types.js';

/**
 * Read `throwOnNonZero` from `raw()` options, rejecting non-booleans.
 *
 * The caller's object is passed to the runner as is, so options supplied through getters or a
 * prototype (`stdin`, `signal`, ...) keep working; the runner ignores `throwOnNonZero`.
 */
export function splitRawOpts(opts: RawExecOpts | undefined): {
  throwOnNonZero: boolean;
  runOpts: CommandExecOpts;
} {
  const throwOnNonZero: unknown = opts?.throwOnNonZero;
  if (throwOnNonZero !== undefined && typeof throwOnNonZero !== 'boolean') {
    const got = throwOnNonZero === null ? 'null' : typeof throwOnNonZero;
    throw new GitArgumentError(`throwOnNonZero must be a boolean, got ${got}`);
  }
  return { throwOnNonZero: throwOnNonZero === true, runOpts: opts ?? {} };
}
