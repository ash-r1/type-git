import type { GitContext } from '../../core/context.js';
import type { LsRemoteOpts, LsRemoteResult } from '../../core/git.js';
import { checkedOperand, checkedRefSortKey } from '../../core/operands.js';
import { validateOptions } from '../../core/option-rules.js';
import type { ExecOpts } from '../../core/types.js';
import { contextRunner } from '../../internal/repo-state.js';
import { parseLsRemote } from '../../parsers/index.js';

/**
 * List references in a remote repository
 *
 * Wraps: `git ls-remote <url>`
 */
export async function lsRemoteUrl(
  ctx: GitContext,
  url: string,
  opts?: LsRemoteOpts & ExecOpts,
): Promise<LsRemoteResult> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  validateOptions('lsRemote', opts);
  const args = ['ls-remote'];

  // Ref type filters
  if (opts?.heads) {
    args.push('--heads');
  }

  if (opts?.tags) {
    args.push('--tags');
  }

  if (opts?.refs) {
    args.push('--refs');
  }

  // New options

  if (opts?.sort !== undefined) {
    args.push('--sort', checkedRefSortKey('lsRemote', opts.sort));
  }

  args.push(checkedOperand('lsRemote', 'url', url));

  const result = await runner.runOrThrow({ type: 'global' }, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
  });

  const refs = parseLsRemote(result.stdout);

  return { refs };
}
