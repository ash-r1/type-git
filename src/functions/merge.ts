import type { NonEmptyRevision } from '../core/literal-values.js';
import {
  checkedBooleanOrNo,
  checkedOptionChoice,
  checkedOptionValue,
  checkedRevision,
} from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { MergeControlOpts, MergeOpts, MergeOutput, WorktreeRepo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { checkedCInt } from '../internal/c-int.js';
import { CONTINUE_WITHOUT_EDITOR } from '../internal/continue-editor.js';
import { lfsModeEnv, repoStateOf, withoutCallEnv } from '../internal/repo-state.js';

/**
 * Merge branches
 *
 * Wraps: `git merge` (once)
 *
 * Returns what Git printed (`raw`, its standard output). A merge that stops on conflicts throws
 * `GitError` with category `conflict` (Git's output, with its `CONFLICT` lines, is in the
 * error's context); read the conflicted paths with `status()`. Use `mergeEx()` for the
 * new HEAD, whether it was a fast-forward, and the conflicted paths as a result.
 *
 * Without a branch, `git merge` merges the current branch's upstream (Git's
 * `merge.defaultToUpstream`, on by default): `merge(repo)` or `merge(repo, opts)`. Git fails when
 * the branch has no upstream or that setting is off. Options whose `abort`, `continue` and
 * `quit` are all false or missing start such a merge too.
 *
 * To conclude a merge in progress, pass only the options: `merge(repo, { continue: true })`.
 * `continue` runs `git -c core.editor=: merge --continue`, which commits the prepared message
 * as it is; with `commit.cleanup` set to `whitespace` or `verbatim`, its comment lines stay in
 * the message (`mergeEx()` strips them).
 *
 * @example
 * ```typescript
 * await git.merge(repo, 'feature-branch');
 * await git.merge(repo); // the upstream
 * await git.merge(repo, { abort: true });
 * ```
 */
export function merge(repo: WorktreeRepo, opts: MergeControlOpts): Promise<MergeOutput>;
export function merge(repo: WorktreeRepo, opts?: MergeOpts & ExecOpts): Promise<MergeOutput>;
export function merge<B extends string>(
  repo: WorktreeRepo,
  branch: NonEmptyRevision<B>,
  opts?: MergeOpts & ExecOpts,
): Promise<MergeOutput>;
export async function merge(
  repo: WorktreeRepo,
  branchOrOpts?: string | MergeControlOpts | (MergeOpts & ExecOpts),
  maybeOpts?: MergeOpts & ExecOpts,
): Promise<MergeOutput> {
  // undefined: no branch, so Git merges the upstream.
  let branch: string | undefined;
  let opts: (MergeOpts & ExecOpts) | undefined;
  if (branchOrOpts === undefined || (typeof branchOrOpts === 'object' && branchOrOpts !== null)) {
    if (maybeOpts !== undefined) {
      throw new GitArgumentError('merge: pass the options once, without a branch');
    }
    opts = branchOrOpts;
    branch = undefined;
  } else {
    branch = branchOrOpts;
    opts = maybeOpts;
  }
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('merge', opts);
  if (opts?.abort) {
    const result = await runner.runOrThrow(context, ['merge', '--abort'], {
      signal: opts?.signal,
    });
    return { raw: result.stdout };
  }

  if (opts?.continue) {
    // Git concludes the merge with `git commit`, which opens an editor for the prepared message;
    // with no terminal that fails. See CONTINUE_WITHOUT_EDITOR.
    const result = await runner.runOrThrow(
      context,
      [...CONTINUE_WITHOUT_EDITOR, 'merge', '--continue'],
      { signal: opts?.signal },
    );
    return { raw: result.stdout };
  }

  if (opts?.quit) {
    const result = await runner.runOrThrow(context, ['merge', '--quit'], withoutCallEnv(opts));
    return { raw: result.stdout };
  }
  // Read the progress option and callbacks once, so a getter gives the argv and the runner the
  // same values.
  const progress = opts?.progress;
  const onProgress = opts?.onProgress;
  const onLfsProgress = opts?.onLfsProgress;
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

  // A value outside the type would otherwise be dropped, leaving Git's configured behavior.
  checkedOptionChoice(
    'merge',
    'ff',
    opts?.ff,
    (['only', 'no', true, false] as unknown[]).includes(opts?.ff),
    "'only', 'no', true or false",
  );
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

  // An empty strategy option is passed on; Git refuses `-X ''` once it runs a merge strategy.
  if (opts?.strategyOption !== undefined) {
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

  checkedOptionChoice(
    'merge',
    'log',
    opts?.log,
    typeof opts?.log === 'boolean' || typeof opts?.log === 'number' || opts?.log === 'no',
    "a boolean, a number or 'no'",
  );
  if (opts?.log !== undefined) {
    if (opts.log === 'no') {
      args.push('--no-log');
    } else if (opts.log === true) {
      args.push('--log');
    } else if (typeof opts.log === 'number') {
      args.push(`--log=${checkedCInt('merge', 'log', opts.log)}`);
    }
  }

  if (opts?.cleanup !== undefined) {
    args.push(`--cleanup=${checkedOptionValue('merge', 'cleanup', opts.cleanup)}`);
  }

  if (opts?.rerereAutoupdate !== undefined) {
    args.push(opts.rerereAutoupdate ? '--rerere-autoupdate' : '--no-rerere-autoupdate');
  }

  checkedBooleanOrNo('merge', 'verifySignatures', opts?.verifySignatures);
  if (opts?.verifySignatures === 'no') {
    args.push('--no-verify-signatures');
  } else if (opts?.verifySignatures) {
    args.push('--verify-signatures');
  }

  if (opts?.verbose) {
    args.push('--verbose');
  }

  if (opts?.quiet) {
    args.push('--quiet');
  }

  // Git reports rename detection to a pipe only with --progress (updating files it reports
  // regardless); an explicit `progress` wins.
  if (progress === true || (progress === undefined && onProgress)) {
    args.push('--progress');
  } else if (progress === false) {
    args.push('--no-progress');
  }

  if (opts?.allowUnrelatedHistories) {
    args.push('--allow-unrelated-histories');
  }

  checkedOptionChoice(
    'merge',
    'gpgSign',
    opts?.gpgSign,
    typeof opts?.gpgSign === 'boolean' ||
      (typeof opts?.gpgSign === 'string' && opts.gpgSign !== ''),
    "a boolean, a non-empty key ID or 'no'",
  );
  if (opts?.gpgSign !== undefined) {
    if (opts.gpgSign === 'no') {
      args.push('--no-gpg-sign');
    } else if (opts.gpgSign === true) {
      args.push('-S');
    } else if (typeof opts.gpgSign === 'string') {
      args.push(`-S${opts.gpgSign}`);
    }
  }

  checkedBooleanOrNo('merge', 'autostash', opts?.autostash);
  if (opts?.autostash === 'no') {
    args.push('--no-autostash');
  } else if (opts?.autostash) {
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

  // Git cannot merge an empty word ("not something we can merge").
  if (branch !== undefined) {
    args.push(checkedRevision('merge', 'branch', branch));
  }

  // A merge that stops on conflicts exits 1 with CONFLICT lines on stdout: the runner classifies
  // that as category 'conflict'.
  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress,
    onLfsProgress,
    env: lfsModeEnv(state),
  });
  return { raw: result.stdout };
}
