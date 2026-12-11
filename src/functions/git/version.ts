import type { ExecOpts } from '../../core/types.js';
import { type GitHandle, gitStateOf } from '../../internal/repo-state.js';

// Regex for parsing git version output
const GIT_VERSION_REGEX = /git version (\S+)/;

/**
 * Get git version
 */
export async function version(git: GitHandle, opts?: ExecOpts): Promise<string> {
  const state = gitStateOf(git);
  const { runner } = state;
  if (state.cachedVersion) {
    return state.cachedVersion;
  }

  const result = await runner.runOrThrow({ type: 'global' }, ['--version'], {
    signal: opts?.signal,
  });

  // Parse "git version X.Y.Z" format
  const match = result.stdout.match(GIT_VERSION_REGEX);
  const parsed = match?.[1] ?? result.stdout.trim();

  state.cachedVersion = parsed;
  return parsed;
}
