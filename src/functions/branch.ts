import type {
  ExistingBranchName,
  NewBranchName,
  NonEmptyRevision,
  RefSortKey,
} from '../core/literal-values.js';
import {
  checkedBooleanOrNo,
  checkedBranchOperand,
  checkedNewBranchName,
  checkedOperand,
  checkedOptionValue,
  checkedRefSortKey,
  checkedRevision,
} from '../core/operands.js';
import type {
  BranchCopyOpts,
  BranchCreateOpts,
  BranchDeleteOpts,
  BranchInfo,
  BranchOpts,
  BranchRenameOpts,
  Repo,
} from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../internal/options-snapshot.js';
import { repoStateOf, withoutCallEnv } from '../internal/repo-state.js';
import { outputLine, parseLines } from '../parsers/index.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';

const BRANCH_CREATE_OPTION_KEYS = [
  ...optionKeys<BranchCreateOpts>({
    startPoint: true,
    force: true,
    track: true,
    createReflog: true,
    recurseSubmodules: true,
  }),
  ...EXEC_OPTION_KEYS,
];

/**
 * The object name atom for `branchList`, abbreviated as `git branch -v --abbrev=<n>` would show
 * it: 0 means the full name, and a length below 4 (negative included) means at least 4
 * characters. Git reads `--abbrev` as a C int, so a value that is not a 32-bit integer is refused
 * here rather than wrapped as Git would.
 */
function branchObjectNameAtom(abbrev: number | undefined): string {
  if (abbrev === undefined) {
    return '%(objectname:short)';
  }
  if (!Number.isInteger(abbrev) || abbrev < -(2 ** 31) || abbrev >= 2 ** 31) {
    throw new GitArgumentError(
      `branchList: abbrev must be an integer from -2147483648 to 2147483647 (got ${abbrev})`,
    );
  }
  if (abbrev === 0) {
    return '%(objectname)';
  }
  return `%(objectname:short=${Math.min(Math.max(abbrev, 4), 64)})`;
}

/**
 * List branches
 *
 * Wraps: `git branch --list`
 *
 * A literal `sort` that names no field Git knows is a type error (see `RefSortKey`).
 */
export function branchList<Sort extends string | undefined = string | undefined>(
  repo: Repo,
  opts?: BranchOpts & ExecOpts & { sort?: RefSortKey<Sort> | undefined },
): Promise<BranchInfo[]>;
export async function branchList(repo: Repo, opts?: BranchOpts & ExecOpts): Promise<BranchInfo[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  // A --format replaces the -v/--abbrev columns, so the format carries what they would show.
  // Full names, shortened below: `:short` gives the shortest unambiguous name, so a branch `foo`
  // reads `heads/foo` when a tag `foo` exists, and `refs/remotes/origin/HEAD` reads `origin`.
  const fields = [
    '%(refname)',
    branchObjectNameAtom(opts?.abbrev),
    '%(upstream)',
    '%(upstream:track,nobracket)',
    '%(HEAD)',
    ...(opts?.verbose ? ['%(contents:subject)'] : []),
  ];
  // A closing NUL ends each record, so a CR that Git prints in the subject (Git 2.25 keeps one at
  // its end) stays apart from a CRLF line ending.
  // --no-column: column.branch or column.ui would join the records into rows, dropping the NULs.
  const args = ['branch', '--list', '--no-column', `--format=${fields.join('%00')}%00`];

  // Existing options
  if (opts?.all) {
    args.push('--all');
  }

  // Git keeps only the last of --all and --remotes; all already includes the remote branches.
  if (opts?.remotes && !opts.all) {
    args.push('--remotes');
  }

  if (opts?.verbose) {
    args.push('--verbose');
  }

  // New options
  if (opts?.quiet) {
    args.push('--quiet');
  }

  if (opts?.contains !== undefined) {
    args.push(`--contains=${checkedOptionValue('branchList', 'contains', opts.contains)}`);
  }

  if (opts?.noContains !== undefined) {
    args.push(`--no-contains=${checkedOptionValue('branchList', 'noContains', opts.noContains)}`);
  }

  if (opts?.abbrev !== undefined) {
    args.push(`--abbrev=${opts.abbrev}`);
  }

  if (opts?.merged !== undefined) {
    args.push(`--merged=${checkedOptionValue('branchList', 'merged', opts.merged)}`);
  }

  if (opts?.noMerged !== undefined) {
    args.push(`--no-merged=${checkedOptionValue('branchList', 'noMerged', opts.noMerged)}`);
  }

  if (opts?.sort !== undefined) {
    args.push(`--sort=${checkedRefSortKey('branchList', opts.sort)}`);
  }

  if (opts?.pointsAt !== undefined) {
    args.push(`--points-at=${checkedOptionValue('branchList', 'pointsAt', opts.pointsAt)}`);
  }

  if (opts?.ignoreCase) {
    args.push('--ignore-case');
  }

  // After `--`, a pattern that starts with `-` stays a pattern.
  if (opts?.patterns !== undefined) {
    args.push('--', ...(typeof opts.patterns === 'string' ? [opts.patterns] : opts.patterns));
  }

  // `git branch` translates %(upstream:track) (`[gone]`), which `gone` is read from.
  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });

  const branches: BranchInfo[] = [];
  // Untrimmed, so the subject keeps trailing whitespace as Git prints it; whatever follows the
  // closing NUL is only the line ending.
  for (const line of parseLines(result.stdout, { trim: false })) {
    const parts = line.split('\0');
    const name = parts[0];
    const commit = parts[1];
    const upstream = parts[2];
    const trackInfo = parts[3];
    const head = parts[4];
    const subject = parts[5];
    if (name !== undefined && commit !== undefined) {
      branches.push({
        name: branchName(name),
        ...(name.startsWith('refs/') ? { ref: name } : {}),
        commit,
        current: head === '*',
        upstream: upstream ? branchName(upstream) : undefined,
        gone: trackInfo?.includes('gone') === true,
        ...(opts?.verbose ? { subject: subject ?? '' } : {}),
      });
    }
  }

  return branches;
}

/**
 * A full ref name as `git branch` lists it: `refs/heads/` and `refs/remotes/` are removed, and
 * any other name (the detached-HEAD record, such as `(HEAD detached at 1a2b3c4)`) is kept.
 */
function branchName(ref: string): string {
  for (const prefix of ['refs/heads/', 'refs/remotes/']) {
    if (ref.startsWith(prefix)) {
      return ref.slice(prefix.length);
    }
  }
  return ref;
}

/**
 * Get current branch name
 *
 * Wraps: `git symbolic-ref --quiet HEAD`
 *
 * Returns the branch HEAD points to without `refs/heads/` (also for an unborn branch), or `null`
 * when HEAD is detached. The name is the branch's own even when a tag or another ref has the same
 * name (`git symbolic-ref --short` would print `heads/<name>` then). A HEAD that points outside
 * `refs/heads/` is returned as its full ref name.
 */
export async function branchCurrent(repo: Repo, opts?: ExecOpts): Promise<string | null> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['symbolic-ref', '--quiet', 'HEAD'];
  const result = await runner.run(context, args, withoutCallEnv(opts));
  if (result.exitCode === 1 && !result.aborted) {
    return null;
  }
  runner.checkResult(context, args, result);
  const ref = outputLine(result.stdout);
  return ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref;
}

/**
 * Create a new branch
 *
 * Wraps: `git branch <name>`
 *
 * A literal `name` that Git refuses as a branch name in every repository is a type error (see
 * `NewBranchName`); a value typed as plain `string` is checked at runtime instead.
 */
export function branchCreate<T extends string>(
  repo: Repo,
  name: NewBranchName<T>,
  options?: BranchCreateOpts & ExecOpts,
): Promise<void>;
export async function branchCreate(
  repo: Repo,
  name: string,
  options?: BranchCreateOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  if ((options as { setUpstreamTo?: unknown } | undefined)?.setUpstreamTo !== undefined) {
    // Removed in 0.12: it ran a second command. Untyped callers are told instead of ignored.
    throw new GitArgumentError(
      'branchCreate: setUpstreamTo was removed; call branchSetUpstream() after branchCreate()',
    );
  }
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, BRANCH_CREATE_OPTION_KEYS);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['branch'];

  // Existing options
  if (opts?.force) {
    args.push('--force');
  }

  checkedBooleanOrNo('branchCreate', 'track', opts?.track);
  if (opts?.track === 'no') {
    args.push('--no-track');
  } else if (opts?.track) {
    args.push('--track');
  }

  // New options
  if (opts?.createReflog) {
    args.push('--create-reflog');
  }

  if (opts?.recurseSubmodules) {
    args.push('--recurse-submodules');
  }

  args.push(checkedOperand('branchCreate', 'name', name));
  checkedNewBranchName('branchCreate', 'name', name);

  if (opts?.startPoint !== undefined) {
    args.push(checkedRevision('branchCreate', 'startPoint', opts.startPoint));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Set the upstream of a branch
 *
 * Wraps: `git branch --set-upstream-to=<upstream> <branch>`
 *
 * @example
 * ```typescript
 * await git.branchCreate(repo, 'topic', { startPoint: 'origin/main' });
 * await git.branchSetUpstream(repo, 'topic', 'origin/main');
 * ```
 */
export function branchSetUpstream<U extends string>(
  repo: Repo,
  branch: string,
  upstream: NonEmptyRevision<U>,
  opts?: ExecOpts,
): Promise<void>;
export async function branchSetUpstream(
  repo: Repo,
  branch: string,
  upstream: string,
  opts?: ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  // The upstream is attached to the option (`=`), so a value starting with '-' stays its value.
  await runner.runOrThrow(
    context,
    [
      'branch',
      `--set-upstream-to=${checkedRevision('branchSetUpstream', 'upstream', upstream)}`,
      checkedOperand('branchSetUpstream', 'branch', branch),
    ],
    { signal: opts?.signal },
  );
}

/**
 * Remove the upstream of a branch
 *
 * Wraps: `git branch --unset-upstream <branch>`
 *
 * Git fails when the branch has no upstream, including a branch that does not exist. `HEAD` names
 * the current branch; `@{-N}` names the branch it resolves to, except in old Git such as 2.25,
 * which looks for a branch of that name. An empty name is refused: Git would read it as the
 * current branch.
 *
 * @example
 * ```typescript
 * await git.branchUnsetUpstream(repo, 'topic');
 * ```
 */
export function branchUnsetUpstream<B extends string>(
  repo: Repo,
  branch: ExistingBranchName<B>,
  opts?: ExecOpts,
): Promise<void>;
export async function branchUnsetUpstream(
  repo: Repo,
  branch: string,
  opts?: ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  if (branch === '') {
    throw new GitArgumentError(
      'branchUnsetUpstream: branch must not be empty; Git would unset the upstream of the current branch.',
    );
  }
  await runner.runOrThrow(
    context,
    ['branch', '--unset-upstream', checkedBranchOperand('branchUnsetUpstream', 'branch', branch)],
    { signal: opts?.signal },
  );
}

/**
 * Delete a branch
 *
 * Wraps: `git branch -d|-D <name>`
 *
 * Runs Git once and deletes what `git branch` deletes. In a work tree Git refuses to delete the
 * branch checked out there. In a bare repository it deletes the branch HEAD points to, usually
 * even without `force`: Git checks that a branch is merged into its upstream, or without one into
 * HEAD, here that branch itself. HEAD is then left unborn: `log()` fails (Git reports that the
 * branch has no commits yet) and a clone gets an empty work tree. `branchDeleteEx()` refuses to
 * delete that branch.
 *
 * A bare repository keeps no reflog by default. To be able to restore a branch, read its commit
 * first (`revParse(repo, 'refs/heads/<name>')`); afterwards, unless another ref reaches it,
 * `git fsck` reports it as a dangling commit until `git gc` prunes unreachable objects older than
 * `gc.pruneExpire` (two weeks by default, counted from when the object was written, so an old
 * commit can go at the next gc). Restore the branch with
 * `raw(repo, ['update-ref', 'refs/heads/<name>', <commit>])`, or push it again from a clone.
 */
export function branchDelete<N extends string>(
  repo: Repo,
  name: ExistingBranchName<N>,
  opts?: BranchDeleteOpts & ExecOpts,
): Promise<void>;
export async function branchDelete(
  repo: Repo,
  name: string,
  opts?: BranchDeleteOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['branch'];

  if (opts?.remote) {
    args.push('-r');
  }

  if (opts?.force) {
    args.push('-D');
  } else {
    args.push('-d');
  }

  args.push(checkedBranchOperand('branchDelete', 'name', name));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Rename a branch
 *
 * Wraps: `git branch -m <old> <new>`
 *
 * A literal `newName` that Git refuses as a branch name in every repository is a type error (see
 * `NewBranchName`).
 */
export function branchRename<T extends string, O extends string = string>(
  repo: Repo,
  oldName: ExistingBranchName<O>,
  newName: NewBranchName<T>,
  opts?: BranchRenameOpts & ExecOpts,
): Promise<void>;
export async function branchRename(
  repo: Repo,
  oldName: string,
  newName: string,
  opts?: BranchRenameOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    [
      'branch',
      opts?.force ? '-M' : '-m',
      checkedBranchOperand('branchRename', 'oldName', oldName),
      checkedNewBranchName(
        'branchRename',
        'newName',
        checkedOperand('branchRename', 'newName', newName),
      ),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Copy a branch
 *
 * Wraps: `git branch -c|-C <old> <new>`
 *
 * Git copies the branch with its configuration (such as its upstream) and its reflog, and leaves
 * HEAD where it is. Copying a branch onto its own name does nothing.
 *
 * A literal `newName` that Git refuses as a branch name in every repository is a type error (see
 * `NewBranchName`).
 *
 * @example
 * ```typescript
 * await git.branchCopy(repo, 'topic', 'topic-backup');
 * ```
 */
export function branchCopy<T extends string, O extends string = string>(
  repo: Repo,
  oldName: ExistingBranchName<O>,
  newName: NewBranchName<T>,
  opts?: BranchCopyOpts & ExecOpts,
): Promise<void>;
export async function branchCopy(
  repo: Repo,
  oldName: string,
  newName: string,
  opts?: BranchCopyOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    [
      'branch',
      opts?.force ? '-C' : '-c',
      checkedBranchOperand('branchCopy', 'oldName', oldName),
      checkedNewBranchName(
        'branchCopy',
        'newName',
        checkedOperand('branchCopy', 'newName', newName),
      ),
    ],
    { signal: opts?.signal },
  );
}
