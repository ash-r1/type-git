/**
 * Removing the directory that an aborted `clone` or `init` created.
 */

import type { FsAdapter } from '../core/adapters.js';

/**
 * Waits between the attempts to remove the destination, in milliseconds (about three seconds in
 * all).
 */
const RETRY_DELAYS_MS: readonly number[] = [100, 200, 400, 800, 1600];

/** Error codes (Node and Bun) of a removal that can work once other processes let go of files. */
const TRANSIENT_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY', 'EMFILE', 'ENFILE']);

/**
 * Whether a failed removal is worth retrying: a transient error code, or Deno's `Busy` (a sharing
 * violation) and `PermissionDenied` (a file still open for deletion), which carry no code.
 */
function isTransient(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const { code, name } = error as { code?: unknown; name?: unknown };
  return (
    (typeof code === 'string' && TRANSIENT_CODES.has(code)) ||
    name === 'Busy' ||
    name === 'PermissionDenied'
  );
}

/**
 * Remove `path`, the destination an aborted `clone` or `init` created, retrying while it fails.
 *
 * The removal can fail for a while after the abort: on Windows the built-in adapters end Git's
 * descendants (the `git clone` of each submodule under `clone --recurse-submodules`, for example)
 * from a separate PowerShell process a moment after Git itself, and until then those processes
 * hold files in the destination open, so the removal fails with `EBUSY` or `EPERM`. Such transient
 * failures are retried; any other failure, or a transient one that outlasts the last attempt, is
 * given up silently, because the caller rethrows the `Aborted` error either way: the destination
 * (or what is left of it) then stays in place. The removal is best-effort in another way too: a
 * descendant that has not been ended yet can create files again after it.
 *
 * @param wait - Waits for the given number of milliseconds (tests replace it).
 */
export async function removeAbortedDestination(
  fs: FsAdapter,
  path: string,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fs.deleteDirectory(path);
      return;
    } catch (error) {
      const delay = isTransient(error) ? RETRY_DELAYS_MS[attempt] : undefined;
      if (delay === undefined) {
        return;
      }
      await wait(delay);
    }
  }
}
