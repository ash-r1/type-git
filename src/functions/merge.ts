import { checkedOperand, checkedOptionValue } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { MergeControlOpts, MergeOpts, MergeResult, WorktreeRepo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { mergeContinueOptions } from '../internal/continue-editor.js';
import { lfsModeEnv, repoStateOf } from '../internal/repo-state.js';
import { parsePorcelainV2 } from '../parsers/index.js';

/**
 * Merge branches
 *
 * Wraps: `git merge`
 *
 * To conclude a merge in progress, pass only the options: `merge(repo, { continue: true })`.
 *
 * @example
 * ```typescript
 * const result = await git.merge(repo, 'feature-branch');
 * await git.merge(repo, { abort: true });
 * ```
 */
export function merge(repo: WorktreeRepo, opts: MergeControlOpts): Promise<MergeResult>;
export function merge(
  repo: WorktreeRepo,
  branch: string,
  opts?: MergeOpts & ExecOpts,
): Promise<MergeResult>;
export async function merge(
  repo: WorktreeRepo,
  branchOrOpts: string | MergeControlOpts,
  maybeOpts?: MergeOpts & ExecOpts,
): Promise<MergeResult> {
  let branch: string;
  let opts: (MergeOpts & ExecOpts) | undefined;
  if (typeof branchOrOpts === 'object' && branchOrOpts !== null) {
    if (maybeOpts !== undefined) {
      throw new GitArgumentError('merge: pass the options once, without a branch');
    }
    opts = branchOrOpts;
    if (!(opts.abort || opts.continue || opts.quit)) {
      throw new GitArgumentError('merge: without a branch, pass abort, continue or quit');
    }
    branch = '';
  } else {
    branch = branchOrOpts;
    opts = maybeOpts;
  }
  const state = repoStateOf(repo, 'worktree');
  const { runner, context } = state;
  validateOptions('merge', opts);
  if (opts?.abort) {
    await runner.runOrThrow(context, ['merge', '--abort'], {
      signal: opts?.signal,
    });
    return { success: true };
  }

  if (opts?.continue) {
    // Git concludes the merge with `git commit`, which opens an editor for the prepared message;
    // with no terminal that fails. See mergeContinueOptions.
    const leading = await mergeContinueOptions(runner, context, opts?.signal);
    await runner.runOrThrow(context, [...leading, 'merge', '--continue'], {
      signal: opts?.signal,
    });
    const hash = (await runner.runOrThrow(context, ['rev-parse', 'HEAD'])).stdout.trim();
    return { success: true, hash };
  }

  if (opts?.quit) {
    await runner.runOrThrow(context, ['merge', '--quit'], opts);
    return { success: true };
  }
  const args = ['merge'];

  // Existing options
  // An empty message is forwarded: Git refuses `-m ''` for a merge commit instead of using the
  // default message.
  if (opts?.message !== undefined) {
    args.push('-m', opts.message);
  }

  if (opts?.file !== undefined) {
    args.push('--file', checkedOptionValue('merge', 'file', opts.file));
  }

  if (opts?.ff === 'only') {
    args.push('--ff-only');
  } else if (opts?.ff === 'no' || opts?.ff === false) {
    args.push('--no-ff');
  }

  if (opts?.squash) {
    args.push('--squash');
  }

  if (opts?.noCommit) {
    args.push('--no-commit');
  }

  if (opts?.strategy !== undefined) {
    args.push('-s', checkedOptionValue('merge', 'strategy', opts.strategy));
  }

  if (opts?.strategyOption) {
    const strategyOpts = Array.isArray(opts.strategyOption)
      ? opts.strategyOption
      : [opts.strategyOption];
    for (const opt of strategyOpts) {
      args.push('-X', opt);
    }
  }

  if (opts?.noVerify) {
    args.push('--no-verify');
  }

  // New options
  if (opts?.noDiffstat) {
    args.push('-n');
  } else if (opts?.stat) {
    args.push('--stat');
  }

  if (opts?.compactSummary) {
    args.push('--compact-summary');
  }

  if (opts?.log !== undefined) {
    if (opts.log === true) {
      args.push('--log');
    } else if (typeof opts.log === 'number') {
      args.push(`--log=${opts.log}`);
    }
  }

  if (opts?.cleanup) {
    args.push(`--cleanup=${opts.cleanup}`);
  }

  if (opts?.rerereAutoupdate !== undefined) {
    args.push(opts.rerereAutoupdate ? '--rerere-autoupdate' : '--no-rerere-autoupdate');
  }

  if (opts?.verifySignatures) {
    args.push('--verify-signatures');
  }

  if (opts?.verbose) {
    args.push('--verbose');
  }

  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.allowUnrelatedHistories) {
    args.push('--allow-unrelated-histories');
  }

  if (opts?.gpgSign !== undefined) {
    if (opts.gpgSign === true) {
      args.push('-S');
    } else if (typeof opts.gpgSign === 'string') {
      args.push(`-S${opts.gpgSign}`);
    }
  }

  if (opts?.autostash) {
    args.push('--autostash');
  }

  if (opts?.overwriteIgnore === false) {
    args.push('--no-overwrite-ignore');
  }

  if (opts?.signoff) {
    args.push('--signoff');
  }

  if (opts?.intoName !== undefined) {
    args.push(`--into-name=${opts.intoName}`);
  }

  args.push(checkedOperand('merge', 'branch', branch));

  const result = await runner.run(context, args, {
    signal: opts?.signal,
    env: lfsModeEnv(state),
  });

  if (result.aborted) {
    runner.checkResult(context, args, result);
  }
  if (result.exitCode !== 0) {
    // Only actual merge conflicts are represented as a result. Other failures throw.
    const statusResult = await runner.runOrThrow(context, ['status', '--porcelain=v2', '-z'], {
      signal: opts?.signal,
    });
    const conflicts = parsePorcelainV2(statusResult.stdout)
      .filter((entry) => entry.type === 'unmerged')
      .map((entry) => entry.path);
    if (conflicts.length === 0) {
      runner.checkResult(context, args, result);
    }
    return { success: false, conflicts };
  }

  // Get the new HEAD
  const hashResult = await runner.runOrThrow(context, ['rev-parse', 'HEAD'], {
    signal: opts?.signal,
  });

  // Check if it was a fast-forward
  const fastForward =
    result.stdout.includes('Fast-forward') || result.stderr.includes('Fast-forward');

  return {
    success: true,
    hash: hashResult.stdout.trim(),
    fastForward,
  };
}
