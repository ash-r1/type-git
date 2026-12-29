import type { FetchOpts, Repo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { fetch as fetchRepository } from '../internal/transport.js';

/**
 * Fetch from remote
 *
 * Wraps: `git fetch`
 *
 * @example
 * ```typescript
 * await git.fetch(repo, { remote: 'origin', prune: true });
 * ```
 */
export async function fetch(repo: Repo, opts?: FetchOpts & ExecOpts): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  return fetchRepository(runner, context, opts);
}
