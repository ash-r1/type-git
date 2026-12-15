import type { GitContext } from '../../core/context.js';
import type { ExecOpts } from '../../core/types.js';
import { contextRunner } from '../../internal/repo-state.js';

// Regex for parsing git version output
const GIT_VERSION_REGEX = /git version (\S+)/;

/**
 * Get git version
 *
 * Wraps: `git --version`
 */
export async function version(ctx: GitContext, opts?: ExecOpts): Promise<string> {
  const runner = contextRunner(ctx);
  const result = await runner.runOrThrow({ type: 'global' }, ['--version'], {
    signal: opts?.signal,
  });

  // Parse "git version X.Y.Z" format
  const match = result.stdout.match(GIT_VERSION_REGEX);
  return match?.[1] ?? result.stdout.trim();
}
