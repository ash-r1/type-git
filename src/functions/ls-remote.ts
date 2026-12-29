import type { GitContext } from '../core/context.js';
import type { LsRemoteOpts, LsRemoteResult } from '../core/git.js';
import { checkedOperand, checkedOperands, checkedRefSortKey } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { Repo, RepoLsRemoteOpts, RepoLsRemoteResult } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { isGitContext, repoStateOf } from '../internal/repo-state.js';
import { parseLsRemote } from '../parsers/index.js';
import { lsRemoteUrl } from './git/ls-remote.js';

/**
 * List references in a remote repository, given its URL
 *
 * Wraps: `git ls-remote <url>`, with no repository selected
 *
 * @example
 * ```typescript
 * const { refs } = await git.lsRemote(ctx, 'https://github.com/user/repo.git');
 * ```
 */
export function lsRemote(
  ctx: GitContext,
  url: string,
  opts?: LsRemoteOpts & ExecOpts,
): Promise<LsRemoteResult>;
/**
 * List references in a remote of a repository
 *
 * Wraps: `git ls-remote <remote> [refs...]`
 *
 * With a repository, `remote` may be a remote name (e.g., 'origin') as well as a URL, and the
 * repository's configuration applies.
 *
 * @example
 * ```typescript
 * // List all refs from origin
 * const result = await git.lsRemote(repo, 'origin');
 *
 * // List specific branch
 * const result = await git.lsRemote(repo, 'origin', { refs: ['main'] });
 *
 * // List only tags
 * const result = await git.lsRemote(repo, 'origin', { tags: true });
 * ```
 */
export function lsRemote(
  repo: Repo,
  remote: string,
  opts?: RepoLsRemoteOpts & ExecOpts,
): Promise<RepoLsRemoteResult>;
export async function lsRemote(
  target: Repo | GitContext,
  remote: string,
  opts?: (RepoLsRemoteOpts | LsRemoteOpts) & ExecOpts,
): Promise<RepoLsRemoteResult | LsRemoteResult> {
  if (isGitContext(target)) {
    return await lsRemoteUrl(target, remote, opts as LsRemoteOpts & ExecOpts);
  }
  const repoOpts = opts as (RepoLsRemoteOpts & ExecOpts) | undefined;
  const { runner: repoRunner, context } = repoStateOf(target, 'repositoryOrContext');
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('lsRemote', repoOpts);
  const args: string[] = ['ls-remote'];

  // Ref type filters
  if (repoOpts?.heads) {
    args.push('--heads');
  }

  if (repoOpts?.tags) {
    args.push('--tags');
  }

  if (repoOpts?.refsOnly) {
    args.push('--refs');
  }

  // Output options

  if (repoOpts?.sort !== undefined) {
    args.push('--sort', checkedRefSortKey('lsRemote', repoOpts.sort));
  }

  // Add remote name
  args.push(checkedOperand('lsRemote', 'remote', remote));

  // Add specific refs if provided
  if (repoOpts?.refs && repoOpts.refs.length > 0) {
    args.push(...checkedOperands('lsRemote', 'refs', repoOpts.refs));
  }

  const result = await runner.runOrThrow(context, args, {
    signal: repoOpts?.signal,
    onProgress: repoOpts?.onProgress,
  });

  const refs = parseLsRemote(result.stdout);

  return { refs };
}
