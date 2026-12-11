import type { PushOpts } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { type RepoHandle, repoStateOf } from '../internal/repo-state.js';
import { push as pushRepository } from '../internal/transport.js';

/**
 * Push to remote
 */
export async function push(repo: RepoHandle, opts?: PushOpts & ExecOpts): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  return pushRepository(runner, context, opts);
}
