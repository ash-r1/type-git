import { checkedOperands, checkedOptionChoice, checkedOptionValue } from '../core/operands.js';
import { validateInput } from '../core/option-rules.js';
import type { CherryPickOpts, SequencerControlOpts, WorktreeRepo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { CONTINUE_WITHOUT_EDITOR } from '../internal/continue-editor.js';
import {
  EXEC_OPTION_KEYS,
  optionKeys,
  refusedKeys,
  snapshotOptions,
} from '../internal/options-snapshot.js';
import { repoStateOf } from '../internal/repo-state.js';

const CHERRY_PICK_OPTION_KEYS = [
  ...optionKeys<CherryPickOpts>({
    edit: true,
    noCommit: true,
    signoff: true,
    mainline: true,
    strategy: true,
    abort: true,
    continue: true,
    skip: true,
    quit: true,
    cleanup: true,
    rerereAutoupdate: true,
    strategyOption: true,
    gpgSign: true,
    appendCommitName: true,
    ff: true,
    allowEmpty: true,
    allowEmptyMessage: true,
    empty: true,
    keepRedundantCommits: true,
  }),
  ...refusedKeys<CherryPickOpts>('noVerify'),
  ...EXEC_OPTION_KEYS,
];

/**
 * Apply changes from existing commits
 *
 * Wraps: `git cherry-pick`
 *
 * `continue` runs `git -c core.editor=: cherry-pick --continue`, which commits the resolved step with
 * the message Git prepared, as when it is saved unchanged in the editor (Git 2.25 opens the
 * editor for it even without a terminal). `skip` runs with the same option, so `edit` saved by the
 * starting call opens no editor for the later steps either. A `GIT_EDITOR` passed in the
 * environment still runs.
 *
 * @example
 * ```typescript
 * await git.cherryPick(repo, 'abc123');
 * await git.cherryPick(repo, ['abc123', 'def456']);
 * await git.cherryPick(repo, { continue: true }); // after resolving a conflict
 * ```
 */
export function cherryPick(repo: WorktreeRepo, control: SequencerControlOpts): Promise<void>;
export function cherryPick(
  repo: WorktreeRepo,
  commits: string | string[],
  options?: CherryPickOpts & ExecOpts,
): Promise<void>;
export async function cherryPick(
  repo: WorktreeRepo,
  commitsOrControl: string | string[] | SequencerControlOpts,
  maybeOptions?: CherryPickOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  // A control action alone (`cherryPick(repo, { continue: true })`) names no commits.
  const controlOnly =
    typeof commitsOrControl === 'object' &&
    commitsOrControl !== null &&
    !Array.isArray(commitsOrControl);
  if (controlOnly && maybeOptions !== undefined) {
    throw new GitArgumentError('cherryPick: pass the options once, without commits');
  }
  const commits = controlOnly ? [] : (commitsOrControl as string | string[]);
  const options = controlOnly ? (commitsOrControl as CherryPickOpts & ExecOpts) : maybeOptions;
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, CHERRY_PICK_OPTION_KEYS);
  const runner = repoRunner.forCall(opts?.env);
  const control = opts?.abort || opts?.continue || opts?.skip || opts?.quit;
  // Check operands before option probes can spawn Git.
  const commitList = control
    ? []
    : checkedOperands('cherryPick', 'commits', Array.isArray(commits) ? commits : [commits]);
  validateInput(
    'sequencerCommits',
    { control: Boolean(control), commits: commitList, emptyCommit: '' },
    'cherryPick',
  );
  // Refused before validateMainlineOptions, which may run Git to probe integer widths.
  // Git 2.48 and later accept --strategy with every control option (earlier Git refuses it
  // there); --continue and --skip resume the sequencer with it, so only --abort and --quit leave
  // the value unused.
  if (opts?.strategy !== undefined && !opts.abort && !opts.quit) {
    checkedOptionValue('cherryPick', 'strategy', opts.strategy);
  }
  await runner.validateMainlineOptions(context, 'cherryPick', opts, {
    signal: opts?.signal,
  });
  // --continue commits the resolved pick through an editor for the prepared message (Git 2.25
  // opens it even without a terminal), and --continue and --skip open one for each later pick
  // when the sequence was started with --edit; see CONTINUE_WITHOUT_EDITOR.
  const resumes = opts?.continue === true || opts?.skip === true;
  const args = [...(resumes ? CONTINUE_WITHOUT_EDITOR : []), 'cherry-pick'];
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

  if (opts?.signoff) {
    args.push('-s');
  }

  if (opts?.mainline !== undefined) {
    args.push('-m', opts.mainline.toString());
  }

  if (opts?.strategy !== undefined) {
    args.push('--strategy', opts.strategy);
  }

  // New options
  if (opts?.cleanup !== undefined) {
    args.push('--cleanup', checkedOptionValue('cherryPick', 'cleanup', opts.cleanup));
  }

  if (opts?.rerereAutoupdate === true) {
    args.push('--rerere-autoupdate');
  } else if (opts?.rerereAutoupdate === false) {
    args.push('--no-rerere-autoupdate');
  }

  // An empty strategy option is passed on, as merge does; `git cherry-pick -X ''` accepts it.
  if (opts?.strategyOption !== undefined) {
    const strategyOptions = Array.isArray(opts.strategyOption)
      ? opts.strategyOption
      : [opts.strategyOption];
    for (const so of strategyOptions) {
      args.push('-X', so);
    }
  }

  checkedOptionChoice(
    'cherryPick',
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

  if (opts?.appendCommitName) {
    args.push('-x');
  }

  if (opts?.ff) {
    args.push('--ff');
  }

  if (opts?.allowEmpty) {
    args.push('--allow-empty');
  }

  if (opts?.allowEmptyMessage) {
    args.push('--allow-empty-message');
  }

  if (opts?.keepRedundantCommits) {
    args.push('--keep-redundant-commits');
  }

  if (opts?.empty) {
    args.push('--empty', opts.empty);
  }

  if (!control) {
    args.push(...commitList);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}
