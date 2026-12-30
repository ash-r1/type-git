import type { FetchOpts, FetchRefUpdate, Repo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { fetch as fetchRepository } from '../internal/transport.js';

/**
 * Fetch from remote
 *
 * Wraps: `git fetch`
 *
 * Resolves with `undefined`, or with `porcelain: true` (Git 2.41 or later) with the refs Git updated,
 * read from `git fetch --porcelain`.
 *
 * @example
 * ```typescript
 * await git.fetch(repo, { remote: 'origin', prune: true });
 * const updates = await git.fetch(repo, { remote: 'origin', porcelain: true });
 * // [{ status: 'fast-forward', oldOid: '1a2b…', newOid: '5d6e…', ref: 'refs/remotes/origin/main' }]
 * ```
 */
export function fetch(
  repo: Repo,
  opts: FetchOpts & { porcelain: true } & ExecOpts,
): Promise<FetchRefUpdate[]>;
export function fetch(
  repo: Repo,
  opts?: FetchOpts & { porcelain?: false | undefined } & ExecOpts,
): Promise<undefined>;
export function fetch(
  repo: Repo,
  opts?: FetchOpts & ExecOpts,
): Promise<FetchRefUpdate[] | undefined>;
export async function fetch(
  repo: Repo,
  opts?: FetchOpts & ExecOpts,
): Promise<FetchRefUpdate[] | undefined> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  return await fetchRepository(runner, context, opts);
}
