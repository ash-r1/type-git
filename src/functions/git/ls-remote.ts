import type { LsRemoteOpts, LsRemoteResult } from '../../core/git.js';
import { checkedOperand, checkedOptionValue } from '../../core/operands.js';
import { validateOptions } from '../../core/option-rules.js';
import type { ExecOpts } from '../../core/types.js';
import { type GitHandle, gitStateOf } from '../../internal/repo-state.js';
import { parseLsRemote } from '../../parsers/index.js';

/**
 * List references in a remote repository
 */
export async function lsRemote(
  git: GitHandle,
  url: string,
  opts?: LsRemoteOpts & ExecOpts,
): Promise<LsRemoteResult> {
  const { runner } = gitStateOf(git);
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
    args.push('--sort', checkedOptionValue('lsRemote', 'sort', opts.sort));
  }

  args.push(checkedOperand('lsRemote', 'url', url));

  const result = await runner.runOrThrow({ type: 'global' }, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
  });

  const refs = parseLsRemote(result.stdout);

  return { refs };
}
