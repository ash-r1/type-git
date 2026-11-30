/** Shared handling of `raw()` options across `Git`, `WorktreeRepo`, and `BareRepo`. */

import type { CommandExecOpts, RawExecOpts } from '../core/types.js';
import { GitArgumentError } from '../core/types.js';

/** Split `throwOnNonZero` from the options the runner understands, rejecting non-booleans. */
export function splitRawOpts(opts: RawExecOpts | undefined): {
  throwOnNonZero: boolean;
  runOpts: CommandExecOpts;
} {
  const { throwOnNonZero, ...runOpts } = opts ?? {};
  if (throwOnNonZero !== undefined && typeof throwOnNonZero !== 'boolean') {
    throw new GitArgumentError(
      `throwOnNonZero must be a boolean: ${JSON.stringify(throwOnNonZero)}`,
    );
  }
  return { throwOnNonZero: throwOnNonZero === true, runOpts };
}
