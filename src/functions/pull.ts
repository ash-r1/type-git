import {
  checkedBooleanOrNo,
  checkedOperand,
  checkedOperands,
  checkedOptionChoice,
  checkedOptionValue,
  checkedString,
} from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { PullOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { checkedCInt } from '../internal/c-int.js';
import { lfsModeEnv, repoStateOf } from '../internal/repo-state.js';
import { negotiationTipArgs, serverOptionArgs } from '../internal/transport.js';

/**
 * Pull from remote (fetch + merge/rebase)
 *
 * Wraps: `git pull`
 *
 * @example
 * ```typescript
 * await git.pull(repo, { remote: 'origin', rebase: true });
 * ```
 */
export async function pull(repo: WorktreeRepo, opts?: PullOpts & ExecOpts): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('pull', opts);
  const args = ['pull'];

  // Read the progress option and callbacks once, so a getter gives the argv and the runner the
  // same value. Git reports progress to a pipe only with --progress; an explicit `progress` wins
  // (git and LFS progress are streamed over stderr).
  const progress = opts?.progress;
  const onProgress = opts?.onProgress;
  const onLfsProgress = opts?.onLfsProgress;
  if (progress === true || (progress === undefined && (onProgress || onLfsProgress))) {
    args.push('--progress');
  } else if (progress === false) {
    args.push('--no-progress');
  }

  // Existing options
  checkedOptionChoice(
    'pull',
    'rebase',
    opts?.rebase,
    [true, false, 'merges', 'interactive', 'no'].includes(opts?.rebase as never),
    "true, false, 'merges', 'interactive' or 'no'",
  );
  if (opts?.rebase === true) {
    args.push('--rebase');
  } else if (opts?.rebase === 'merges') {
    args.push('--rebase=merges');
  } else if (opts?.rebase === 'interactive') {
    args.push('--rebase=interactive');
  } else if (opts?.rebase === 'no') {
    args.push('--no-rebase');
  }

  // A value outside the type would otherwise be dropped, leaving Git's configured behavior.
  checkedOptionChoice(
    'pull',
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

  if (opts?.tags) {
    args.push('--tags');
  }

  checkedBooleanOrNo('pull', 'prune', opts?.prune);
  if (opts?.prune === 'no') {
    args.push('--no-prune');
  } else if (opts?.prune) {
    args.push('--prune');
  }

  // New options
  if (opts?.verbose) {
    args.push('--verbose');
  }

  if (opts?.quiet) {
    args.push('--quiet');
  }

  checkedOptionChoice(
    'pull',
    'recurseSubmodules',
    opts?.recurseSubmodules,
    [true, false, 'yes', 'on-demand', 'no'].includes(opts?.recurseSubmodules as never),
    "true, false, 'yes', 'on-demand' or 'no'",
  );
  if (opts?.recurseSubmodules !== undefined) {
    if (opts.recurseSubmodules === true || opts.recurseSubmodules === 'yes') {
      args.push('--recurse-submodules=yes');
    } else if (opts.recurseSubmodules === 'on-demand') {
      args.push('--recurse-submodules=on-demand');
    } else if (opts.recurseSubmodules === 'no' || opts.recurseSubmodules === false) {
      args.push('--recurse-submodules=no');
    }
  }

  if (opts?.noStat) {
    args.push('-n');
  } else if (opts?.stat) {
    args.push('--stat');
  }

  if (opts?.compactSummary) {
    args.push('--compact-summary');
  }

  checkedOptionChoice(
    'pull',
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
      args.push(`--log=${checkedCInt('pull', 'log', opts.log)}`);
    }
  }

  if (opts?.signoff) {
    args.push('--signoff');
  }

  if (opts?.squash) {
    args.push('--squash');
  }

  if (opts?.commit !== undefined) {
    args.push(opts.commit ? '--commit' : '--no-commit');
  }

  if (opts?.cleanup !== undefined) {
    args.push(`--cleanup=${checkedOptionValue('pull', 'cleanup', opts.cleanup)}`);
  }

  if (opts?.verify !== undefined) {
    args.push(opts.verify ? '--verify' : '--no-verify');
  }

  checkedBooleanOrNo('pull', 'verifySignatures', opts?.verifySignatures);
  if (opts?.verifySignatures === 'no') {
    args.push('--no-verify-signatures');
  } else if (opts?.verifySignatures) {
    args.push('--verify-signatures');
  }

  checkedBooleanOrNo('pull', 'autostash', opts?.autostash);
  if (opts?.autostash === 'no') {
    args.push('--no-autostash');
  } else if (opts?.autostash) {
    args.push('--autostash');
  }

  if (opts?.strategy !== undefined) {
    args.push(`--strategy=${checkedOptionValue('pull', 'strategy', opts.strategy)}`);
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

  checkedOptionChoice(
    'pull',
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

  if (opts?.allowUnrelatedHistories) {
    args.push('--allow-unrelated-histories');
  }

  if (opts?.all) {
    args.push('--all');
  }

  if (opts?.append) {
    args.push('--append');
  }

  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.jobs !== undefined) {
    args.push(`--jobs=${opts.jobs}`);
  }

  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  if (opts?.keep) {
    args.push('--keep');
  }

  if (opts?.depth !== undefined) {
    args.push(`--depth=${opts.depth}`);
  }

  // An empty date is passed on; Git then fails ("no commits selected for shallow requests").
  if (opts?.shallowSince !== undefined) {
    const since =
      opts.shallowSince instanceof Date
        ? opts.shallowSince.toISOString()
        : checkedString('pull', 'shallowSince', opts.shallowSince);
    args.push(`--shallow-since=${since}`);
  }

  if (opts?.shallowExclude !== undefined) {
    const excludes = Array.isArray(opts.shallowExclude)
      ? opts.shallowExclude
      : [opts.shallowExclude];
    for (const exclude of excludes) {
      args.push(`--shallow-exclude=${checkedOptionValue('pull', 'shallowExclude', exclude)}`);
    }
  }

  if (opts?.deepen !== undefined) {
    args.push(`--deepen=${opts.deepen}`);
  }

  if (opts?.unshallow) {
    args.push('--unshallow');
  }

  if (opts?.updateShallow) {
    args.push('--update-shallow');
  }

  if (opts?.ipv4) {
    args.push('--ipv4');
  }

  if (opts?.ipv6) {
    args.push('--ipv6');
  }

  if (opts?.setUpstream) {
    args.push('--set-upstream');
  }

  // An empty refmap is meaningful (no remote-tracking updates).
  if (opts?.refmap !== undefined) {
    args.push(`--refmap=${opts.refmap}`);
  }

  if (opts?.showForcedUpdates !== undefined) {
    args.push(opts.showForcedUpdates ? '--show-forced-updates' : '--no-show-forced-updates');
  }

  args.push(...serverOptionArgs(opts?.serverOption));
  args.push(...negotiationTipArgs('pull', opts?.negotiationTip));

  // Remote and branch (must be last). Git refuses an empty remote, but takes an empty branch as
  // the remote's HEAD (`git pull origin ''`), which differs from the configured upstream.
  if (opts?.remote !== undefined) {
    args.push(checkedOperand('pull', 'remote', checkedOptionValue('pull', 'remote', opts.remote)));
  }

  if (opts?.branch !== undefined) {
    args.push(checkedOperand('pull', 'branch', opts.branch));
  }

  // As for fetch, an empty refspec is passed on (Git then fetches the remote's HEAD).
  if (opts?.refspec !== undefined) {
    args.push(
      ...checkedOperands(
        'pull',
        'refspec',
        Array.isArray(opts.refspec) ? opts.refspec : [opts.refspec],
      ),
    );
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress,
    onLfsProgress,
    env: lfsModeEnv(state),
  });
}
