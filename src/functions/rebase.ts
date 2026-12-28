import { checkedOptionChoice, checkedOptionValue, checkedRevision } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { RebaseOpts, WorktreeRepo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { CONTINUE_WITHOUT_EDITOR } from '../internal/continue-editor.js';
import { lfsModeEnv, repoStateOf } from '../internal/repo-state.js';

/**
 * Apply options (--apply, --whitespace) select the apply backend, which cmd_rebase refuses
 * once another option has implied the merge backend. These implications depend on two
 * options at once, so they are checked here rather than in the option types.
 */
function checkRebaseBackend(opts: RebaseOpts | undefined): void {
  if (!(opts?.apply || opts?.whitespace)) {
    return;
  }
  const implied =
    opts.root && !opts.onto
      ? '--root without --onto'
      : opts.reapplyCherryPicks !== undefined && !opts.keepBase
        ? '--[no-]reapply-cherry-picks without --keep-base'
        : !opts.apply && opts.ignoreWhitespace
          ? '--ignore-whitespace without --apply'
          : undefined;
  if (implied) {
    throw new GitArgumentError(
      `rebase: ${implied} implies the merge backend, which apply options cannot use [rebase.apply-implied-merge]`,
    );
  }
}

/**
 * Reapply commits on top of another base
 *
 * Wraps: `git rebase`
 *
 * `continue` runs `git -c core.editor=: rebase --continue`, which commits the resolved step with
 * the message Git prepared, as when it is saved unchanged in the editor. With `commit.cleanup` set
 * to `whitespace` or `verbatim`, that message keeps Git's comment lines (the instructions and, in
 * newer Git, the `# Conflicts:` list); with the default or `strip`, they are removed. `scissors`
 * removes only what follows the scissors line Git wrote when the step stopped, so a `# Conflicts:`
 * list written under another setting stays when `scissors` is set only after the stop.
 * The apply backend (`apply`, and the default before Git 2.26) commits the original message
 * unchanged instead. type-git does not override the setting here, because it would apply to every
 * later pick of the rebase too. Keep the default cleanup; or, as `continue` also replays the picks
 * after the resolved step, reword that commit afterwards with an interactive rebase (`amend` only
 * reaches it when it was the last pick).
 *
 * @example
 * ```typescript
 * await git.rebase(repo, { onto: 'main' });
 * await git.rebase(repo, { abort: true });
 * ```
 */
export async function rebase(repo: WorktreeRepo, opts?: RebaseOpts & ExecOpts): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { runner, context } = state;
  validateOptions('rebase', opts);
  checkRebaseBackend(opts);
  // --continue commits the resolved step through an editor for its message; with no terminal
  // that fails. See CONTINUE_WITHOUT_EDITOR.
  const args = opts?.continue ? [...CONTINUE_WITHOUT_EDITOR, 'rebase'] : ['rebase'];
  if (opts?.abort) {
    args.push('--abort');
  }
  if (opts?.continue) {
    args.push('--continue');
  }
  if (opts?.skip) {
    args.push('--skip');
  }
  if (opts?.quit) {
    args.push('--quit');
  }

  if (opts?.onto !== undefined) {
    args.push('--onto', checkedOptionValue('rebase', 'onto', opts.onto));
  }

  if (opts?.rebaseMerges === 'no') {
    args.push('--no-rebase-merges');
  } else if (opts?.rebaseMerges) {
    args.push('--rebase-merges');
  }

  if (opts?.noVerify) {
    args.push('--no-verify');
  }

  // New options
  if (opts?.keepBase) {
    args.push('--keep-base');
  }

  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.verbose) {
    args.push('--verbose');
  }

  if (opts?.signoff) {
    args.push('--signoff');
  }

  if (opts?.committerDateIsAuthorDate) {
    args.push('--committer-date-is-author-date');
  }

  if (opts?.resetAuthorDate) {
    args.push('--reset-author-date');
  }

  if (opts?.ignoreWhitespace) {
    args.push('--ignore-whitespace');
  }

  if (opts?.whitespace !== undefined) {
    args.push('--whitespace', checkedOptionValue('rebase', 'whitespace', opts.whitespace));
  }

  if (opts?.forceRebase) {
    args.push('--force-rebase');
  }

  if (opts?.noFf) {
    args.push('--no-ff');
  }

  if (opts?.apply) {
    args.push('--apply');
  }

  if (opts?.rerereAutoupdate === true) {
    args.push('--rerere-autoupdate');
  } else if (opts?.rerereAutoupdate === false) {
    args.push('--no-rerere-autoupdate');
  }

  if (opts?.empty) {
    args.push('--empty', opts.empty);
  }

  if (opts?.autosquash === true) {
    args.push('--autosquash');
  } else if (opts?.autosquash === false) {
    args.push('--no-autosquash');
  }

  if (opts?.updateRefs === true) {
    args.push('--update-refs');
  } else if (opts?.updateRefs === false) {
    args.push('--no-update-refs');
  }

  checkedOptionChoice(
    'rebase',
    'gpgSign',
    opts?.gpgSign,
    typeof opts?.gpgSign === 'boolean' ||
      (typeof opts?.gpgSign === 'string' && opts.gpgSign !== ''),
    "a boolean, a non-empty key ID or 'no'",
  );
  if (opts?.gpgSign === 'no') {
    args.push('--no-gpg-sign');
  } else if (opts?.gpgSign === true) {
    args.push('-S');
  } else if (typeof opts?.gpgSign === 'string') {
    args.push(`-S${opts.gpgSign}`);
  }

  if (opts?.autostash === true) {
    args.push('--autostash');
  } else if (opts?.autostash === false) {
    args.push('--no-autostash');
  }

  if (opts?.exec !== undefined) {
    const execs: readonly unknown[] = Array.isArray(opts.exec) ? opts.exec : [opts.exec];
    for (const cmd of execs) {
      // check_exec_cmd refuses a blank command (only " \t\r\f\v") and one that spans lines.
      if (typeof cmd !== 'string' || /^[ \t\r\f\v]*$/.test(cmd) || cmd.includes('\n')) {
        throw new GitArgumentError(
          'rebase: exec must be a nonempty command without newlines [rebase.exec-command]',
        );
      }
      args.push('--exec', cmd);
    }
  }

  if (opts?.forkPoint === true) {
    args.push('--fork-point');
  } else if (opts?.forkPoint === false) {
    args.push('--no-fork-point');
  }

  if (opts?.strategy !== undefined) {
    args.push('--strategy', checkedOptionValue('rebase', 'strategy', opts.strategy));
  }

  if (opts?.strategyOption) {
    const strategyOptions = Array.isArray(opts.strategyOption)
      ? opts.strategyOption
      : [opts.strategyOption];
    for (const so of strategyOptions) {
      args.push('-X', so);
    }
  }

  if (opts?.root) {
    args.push('--root');
  }

  if (opts?.rescheduleFailedExec === true) {
    args.push('--reschedule-failed-exec');
  } else if (opts?.rescheduleFailedExec === false) {
    args.push('--no-reschedule-failed-exec');
  }

  if (opts?.reapplyCherryPicks === true) {
    args.push('--reapply-cherry-picks');
  } else if (opts?.reapplyCherryPicks === false) {
    args.push('--no-reapply-cherry-picks');
  }

  const trailers =
    opts?.trailer === undefined
      ? []
      : typeof opts.trailer === 'string'
        ? [opts.trailer]
        : opts.trailer;
  for (const trailer of trailers) {
    // Git refuses an empty trailer only after it has started; a line break would add a second
    // trailer line that the caller did not name as one.
    if (trailer === '' || /[\r\n]/.test(trailer)) {
      throw new GitArgumentError('rebase: trailer must be nonempty and on one line');
    }
    args.push(`--trailer=${trailer}`);
  }

  if (opts?.upstream !== undefined) {
    args.push(checkedRevision('rebase', 'upstream', opts.upstream));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    env: lfsModeEnv(state),
  });
}
