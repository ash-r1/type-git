import type { GitContext } from '../../core/context.js';
import type { ExecOpts } from '../../core/types.js';
import { contextRunner } from '../../internal/repo-state.js';

// Regex for parsing git version output
const GIT_VERSION_REGEX = /git version (\S+)/;

/**
 * Versions the classes already read, by the context they run with. Only a class client puts its
 * context here, so its later commands (an untrusted open, for one) reuse the answer as before the
 * function API. A plain context is never cached: every `version(ctx)` runs Git.
 */
const classVersions = new WeakMap<GitContext, string>();

/** Remember the version a class client read for its context. */
export function rememberClassVersion(ctx: GitContext, found: string): void {
  classVersions.set(ctx, found);
}

/**
 * Get git version
 *
 * Wraps: `git --version`
 */
export async function version(ctx: GitContext, opts?: ExecOpts): Promise<string> {
  const remembered = classVersions.get(ctx);
  if (remembered !== undefined) {
    return remembered;
  }
  const runner = contextRunner(ctx);
  const result = await runner.runOrThrow({ type: 'global' }, ['--version'], {
    signal: opts?.signal,
  });

  // Parse "git version X.Y.Z" format
  const match = result.stdout.match(GIT_VERSION_REGEX);
  return match?.[1] ?? result.stdout.trim();
}
