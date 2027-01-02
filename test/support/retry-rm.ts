/**
 * Vitest setup: every recursive removal in the tests retries a directory that is busy for a moment.
 *
 * On Windows a file stays locked for a while after the Git process that used it has exited (the
 * virus scanner and the search indexer open new files), so removing a temporary repository can
 * fail with EBUSY, EPERM or ENOTEMPTY although nothing of the test still runs. Node's `rm` retries
 * those errors when given `maxRetries`. Rather than repeat the option at every removal (more than
 * 250 test files remove a temporary directory), `rm`, `rmSync` and `fs.rm` get it here whenever a
 * call removes recursively without its own `maxRetries`; `syncBuiltinESMExports` makes the named
 * imports (`import { rm } from 'node:fs/promises'`) see the same functions.
 */
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

/** Node waits `retryDelay` longer on each retry: 10 retries wait 5.5 seconds in all. */
const RETRY = { maxRetries: 10, retryDelay: 100 } as const;

export function withRetry<T>(options: T): T {
  if (
    options !== null &&
    typeof options === 'object' &&
    (options as fs.RmOptions).recursive === true &&
    (options as fs.RmOptions).maxRetries === undefined
  ) {
    return { ...options, ...RETRY };
  }
  return options;
}

// A worker that runs several test files runs this setup again; patch the functions only once.
const PATCHED = Symbol.for('type-git.test.retry-rm');
const patched = fs as typeof fs & { [PATCHED]?: true };
if (patched[PATCHED] !== true) {
  patched[PATCHED] = true;
  patch();
}

function patch(): void {
  const rmPromise = fs.promises.rm;
  fs.promises.rm = (path, options) => rmPromise(path, withRetry(options));

  const rmSync = fs.rmSync;
  fs.rmSync = (path, options) => rmSync(path, withRetry(options));

  const rmCallback = fs.rm;
  fs.rm = ((path: fs.PathLike, options: unknown, callback?: fs.NoParamCallback) =>
    typeof options === 'function'
      ? rmCallback(path, options as fs.NoParamCallback)
      : rmCallback(
          path,
          withRetry(options as fs.RmOptions),
          callback as fs.NoParamCallback,
        )) as typeof fs.rm;

  syncBuiltinESMExports();
}
