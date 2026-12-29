import type { PushOpts, Repo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { push as pushRepository } from '../internal/transport.js';

/**
 * Push to remote
 *
 * Wraps: `git push`
 *
 * @example
 * ```typescript
 * await git.push(repo, { remote: 'origin', refspec: 'main' });
 * ```
 */
export async function push(repo: Repo, opts?: PushOpts & ExecOpts): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  return pushRepository(runner, context, opts);
}
