import type { GitContext } from '../../core/context.js';
import { type ExecOpts, GitArgumentError, GitError } from '../../core/types.js';
import { compareVersions } from '../../internal/version.js';
import { version } from './version.js';

/**
 * Default minimum supported Git version.
 *
 * `checkVersion(ctx)` requires it unless `legacy: true` is passed.
 */
export const MIN_GIT_VERSION = '2.30.0';

/**
 * Legacy minimum Git version, accepted by `checkVersion(ctx, { legacy: true })`.
 * Git 2.25.0 is the default version on Ubuntu 20.04 LTS.
 */
export const LEGACY_GIT_VERSION = '2.25.0';

const MINIMUM_VERSION = /^(\d+\.\d+)(\.\d+)?$/;

/** Options for {@link checkVersion}. */
export type CheckVersionOpts = ExecOpts & {
  /** Accept Git from {@link LEGACY_GIT_VERSION} instead of {@link MIN_GIT_VERSION}. */
  legacy?: boolean | undefined;
  /**
   * Require this version instead (for example `'2.38.0'` or `'2.38'`). Takes precedence over
   * `legacy`.
   */
  minimum?: string | undefined;
};

/**
 * Check that the Git a context runs is new enough, and return its version.
 *
 * type-git never checks the version on its own: commands simply run, and an older Git fails
 * with its own error. Call this once at startup when you want a clear error instead.
 *
 * Wraps: `git --version`
 *
 * @throws GitError with kind `'UnsupportedGitVersion'` when Git is older than required
 *
 * @example
 * ```typescript
 * const ctx = createContext();
 * await git.checkVersion(ctx); // throws on Git older than 2.30.0
 * await git.checkVersion(ctx, { minimum: '2.38.0' });
 * ```
 */
export async function checkVersion(ctx: GitContext, opts?: CheckVersionOpts): Promise<string> {
  const requested = opts?.minimum ?? (opts?.legacy ? LEGACY_GIT_VERSION : MIN_GIT_VERSION);
  // A malformed minimum would parse as 0.0.0 and accept every Git, so refuse it before running.
  const parts = MINIMUM_VERSION.exec(requested);
  if (parts === null) {
    throw new GitArgumentError(
      `checkVersion: minimum ${JSON.stringify(requested)} is not a version such as '2.38.0'.`,
    );
  }
  const minimum = parts[2] === undefined ? `${requested}.0` : requested;
  const found = await version(ctx, opts);
  if (compareVersions(found, minimum) < 0) {
    throw new GitError(
      'UnsupportedGitVersion',
      `Git version ${found} is not supported. Minimum required version is ${minimum}.`,
      {},
    );
  }
  return found;
}
