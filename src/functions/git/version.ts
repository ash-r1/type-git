import type { GitContext } from '../../core/context.js';
import type { ExecOpts } from '../../core/types.js';
import { contextRunner } from '../../internal/repo-state.js';
import { gitVersionFromOutput } from '../../internal/version.js';

/**
 * Get git version
 *
 * Wraps: `git --version`
 */
export async function version(ctx: GitContext, opts?: ExecOpts): Promise<string> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  const result = await runner.runOrThrow({ type: 'global' }, ['--version'], {
    signal: opts?.signal,
  });

  return gitVersionFromOutput(result.stdout);
}
