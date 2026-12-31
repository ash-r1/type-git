import { checkedOperands, checkedOptionChoice, checkedOptionValue } from '../core/operands.js';
import { validateInput } from '../core/option-rules.js';
import type { RevertOpts, SequencerControlOpts, WorktreeRepo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { CONTINUE_WITHOUT_EDITOR } from '../internal/continue-editor.js';
import {
  EXEC_OPTION_KEYS,
  optionKeys,
  refusedKeys,
  snapshotOptions,
} from '../internal/options-snapshot.js';
import { repoStateOf } from '../internal/repo-state.js';

const REVERT_OPTION_KEYS = [
  ...optionKeys<RevertOpts>({
    edit: true,
    noCommit: true,
    mainline: true,
    abort: true,
    continue: true,
    skip: true,
    quit: true,
    cleanup: true,
    signoff: true,
    rerereAutoupdate: true,
    strategy: true,
    strategyOption: true,
    gpgSign: true,
    reference: true,
  }),
  ...refusedKeys<RevertOpts>('noVerify'),
  ...EXEC_OPTION_KEYS,
];

/**
 * Revert existing commits
 *
 * Wraps: `git revert`
 *
 * `continue` runs `git -c core.editor=: revert --continue`, which commits the resolved step with
 * the message Git prepared, as when it is saved unchanged in the editor (Git 2.25 opens the
 * editor for it even without a terminal). `skip` runs with the same option, so `edit` saved by the
 * starting call opens no editor for the later steps either. A `GIT_EDITOR` passed in the
 * environment still runs.
 *
 * @example
 * ```typescript
 * await git.revert(repo, 'abc123');
 * await git.revert(repo, ['abc123', 'def456'], { noCommit: true });
 * await git.revert(repo, { abort: true });
 * ```
 */
export function revert(repo: WorktreeRepo, control: SequencerControlOpts): Promise<void>;
export function revert(
  repo: WorktreeRepo,
  commits: string | string[],
  options?: RevertOpts & ExecOpts,
): Promise<void>;
export async function revert(
  repo: WorktreeRepo,
  commitsOrControl: string | string[] | SequencerControlOpts,
  maybeOptions?: RevertOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  // A control action alone (`revert(repo, { continue: true })`) names no commits.
  const controlOnly =
    typeof commitsOrControl === 'object' &&
    commitsOrControl !== null &&
    !Array.isArray(commitsOrControl);
  if (controlOnly && maybeOptions !== undefined) {
    throw new GitArgumentError('revert: pass the options once, without commits');
  }
  const commits = controlOnly ? [] : (commitsOrControl as string | string[]);
  const options = controlOnly ? (commitsOrControl as RevertOpts & ExecOpts) : maybeOptions;
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, REVERT_OPTION_KEYS);
  const runner = repoRunner.forCall(opts?.env);
  const control = opts?.abort || opts?.continue || opts?.skip || opts?.quit;
  // Check operands before option probes can spawn Git.
  const commitList = control
    ? []
    : checkedOperands('revert', 'commits', Array.isArray(commits) ? commits : [commits]);
  validateInput(
    'sequencerCommits',
    { control: Boolean(control), commits: commitList, emptyCommit: '' },
    'revert',
  );
  // Refused before validateMainlineOptions, which may run Git to probe integer widths.
  // Git 2.48 and later accept --strategy with every control option (earlier Git refuses it
  // there); --continue and --skip resume the sequencer with it, so only --abort and --quit leave
  // the value unused.
  if (opts?.strategy !== undefined && !opts.abort && !opts.quit) {
    checkedOptionValue('revert', 'strategy', opts.strategy);
  }
  await runner.validateMainlineOptions(context, 'revert', opts, {
    signal: opts?.signal,
  });
  // --continue commits the resolved pick through an editor for the prepared message (Git 2.25
  // opens it even without a terminal), and --continue and --skip open one for each later pick
  // when the sequence was started with --edit; see CONTINUE_WITHOUT_EDITOR.
  const resumes = opts?.continue === true || opts?.skip === true;
  const args = [...(resumes ? CONTINUE_WITHOUT_EDITOR : []), 'revert'];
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

  if (opts?.edit) {
    args.push('-e');
  }

  if (opts?.noCommit) {
    args.push('-n');
  }

  if (opts?.mainline !== undefined) {
    args.push('-m', opts.mainline.toString());
  }

  // New options
  if (opts?.cleanup !== undefined) {
    args.push('--cleanup', checkedOptionValue('revert', 'cleanup', opts.cleanup));
  }

  if (opts?.signoff) {
    args.push('--signoff');
  }

  if (opts?.rerereAutoupdate === true) {
    args.push('--rerere-autoupdate');
  } else if (opts?.rerereAutoupdate === false) {
    args.push('--no-rerere-autoupdate');
  }

  if (opts?.strategy !== undefined) {
    args.push('--strategy', opts.strategy);
  }

  // An empty strategy option is passed on, as merge does; `git revert -X ''` accepts it.
  if (opts?.strategyOption !== undefined) {
    const strategyOptions = Array.isArray(opts.strategyOption)
      ? opts.strategyOption
      : [opts.strategyOption];
    for (const so of strategyOptions) {
      args.push('-X', so);
    }
  }

  checkedOptionChoice(
    'revert',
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

  if (opts?.reference) {
    args.push('--reference');
  }

  if (!control) {
    args.push(...commitList);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}
