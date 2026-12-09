import { checkedOperand, checkedOperands, checkedOptionValue } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { RepoLsRemoteOpts, RepoLsRemoteResult } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { type RepoHandle, repoStateOf } from '../internal/repo-state.js';
import { parseLsRemote } from '../parsers/index.js';

/**
 * List references in a remote repository
 */
export async function lsRemote(
  repo: RepoHandle,
  remote: string,
  opts?: RepoLsRemoteOpts & ExecOpts,
): Promise<RepoLsRemoteResult> {
  const { runner, context } = repoStateOf(repo);
  validateOptions('lsRemote', opts);
  const args: string[] = ['ls-remote'];

  // Ref type filters
  if (opts?.heads) {
    args.push('--heads');
  }

  if (opts?.tags) {
    args.push('--tags');
  }

  if (opts?.refsOnly) {
    args.push('--refs');
  }

  // Output options

  if (opts?.sort !== undefined) {
    args.push('--sort', checkedOptionValue('lsRemote', 'sort', opts.sort));
  }

  // Add remote name
  args.push(checkedOperand('lsRemote', 'remote', remote));

  // Add specific refs if provided
  if (opts?.refs && opts.refs.length > 0) {
    args.push(...checkedOperands('lsRemote', 'refs', opts.refs));
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
  });

  const refs = parseLsRemote(result.stdout);

  return { refs };
}
