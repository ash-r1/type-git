import type { PushOpts, PushRefUpdate, Repo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { push as pushRepository } from '../internal/transport.js';

/**
 * Push to remote
 *
 * Wraps: `git push`
 *
 * Resolves with `undefined`, or with `porcelain: true` with the refs Git reported for each push URL,
 * read from `git push --porcelain`.
 *
 * @example
 * ```typescript
 * await git.push(repo, { remote: 'origin', refspec: 'main' });
 * const updates = await git.push(repo, { remote: 'origin', refspec: 'main', porcelain: true });
 * // [{ url: 'https://…', status: 'new', source: 'refs/heads/main', ref: 'refs/heads/main',
 * //    summary: '[new branch]' }]
 * ```
 */
// Without porcelain first: the common call matches the first overload and checks its options once
export function push(
  repo: Repo,
  opts?: PushOpts & { porcelain?: false | undefined } & ExecOpts,
): Promise<undefined>;
export function push(
  repo: Repo,
  opts: PushOpts & { porcelain: true } & ExecOpts,
): Promise<PushRefUpdate[]>;
export function push(repo: Repo, opts?: PushOpts & ExecOpts): Promise<PushRefUpdate[] | undefined>;
// Last, so that `push` as a value still fits a function type that returns `Promise<void>` (a type
// that ignores the result) and `ReturnType<typeof push>` stays `Promise<void>`; a call never
// reaches it, since the overload above takes the same options.
export function push(repo: Repo, opts?: PushOpts & ExecOpts): Promise<void>;
// The overloads above give callers the result type
export async function push(repo: Repo, opts?: PushOpts & ExecOpts): Promise<unknown> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  return await pushRepository(runner, context, opts);
}
