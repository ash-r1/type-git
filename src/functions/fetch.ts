import type { FetchOpts } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { type RepoHandle, repoStateOf } from '../internal/repo-state.js';
import { fetch as fetchRepository } from '../internal/transport.js';

/**
 * Fetch from remote
 */
export async function fetch(repo: RepoHandle, opts?: FetchOpts & ExecOpts): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  return fetchRepository(runner, context, opts);
}
