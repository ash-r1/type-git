import type { NewBranchName, RefSortKey } from '../core/literal-values.js';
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
        gone: trackInfo?.includes('gone'),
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
  const runner = repoRunner.forCall(options?.env);
  if ((options as { setUpstreamTo?: unknown } | undefined)?.setUpstreamTo !== undefined) {
    // Removed in 0.12: it ran a second command. Untyped callers are told instead of ignored.
    throw new GitArgumentError(
      'branchCreate: setUpstreamTo was removed; call branchSetUpstream() after branchCreate()',
    );
  }
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, BRANCH_CREATE_OPTION_KEYS);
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
 * Delete a branch
 *
 * Wraps: `git branch -d|-D <name>`
 */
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

  // In a work tree Git refuses to delete the checked-out branch; in a bare repository it deletes
  // the branch HEAD points to, even with -d, and leaves HEAD unborn. Refuse that here.
  if (context.type === 'bare' && !opts?.remote) {
    const headArgs = ['symbolic-ref', '--quiet', 'HEAD'];
    const head = await runner.run(context, headArgs, { signal: opts?.signal });
    if (head.aborted) {
      runner.checkResult(context, headArgs, head);
    }
    if (head.exitCode === 0 && (await namesHeadBranch(runner, context, name, head.stdout, opts))) {
      throw new GitArgumentError(
        `branchDelete: '${name}' may name the branch HEAD points to; deleting it would leave HEAD unborn`,
      );
    }
  }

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
export function branchRename<T extends string>(
  repo: Repo,
  oldName: string,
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
 * Whether deleting the branch `name` in a bare repository would leave HEAD unborn. The name is
 * expanded as `git branch` expands it (`check-ref-format --branch` handles `@{-N}` and
 * `@{upstream}`); a `@{...}` name that cannot be expanded is refused, as its expansion is unknown,
 * and another name it refuses (such as `HEAD`) is used as it is.
 * The expansion is compared with every link of HEAD's symbolic-ref chain, walked one link at a time
 * with `symbolic-ref --no-recurse` (Git 2.39+). Older Git cannot read one link, so there the name
 * is refused when its own chain ends where HEAD's does, which also refuses an alias of HEAD's
 * branch that HEAD does not go through. Case folds under `core.ignorecase` (a loose ref in another
 * case is the same file there) and Unicode is composed under `core.precomposeunicode`, as Git
 * composes arguments there; both apply also when the name resolves only through the file system
 * matching a loose ref under another spelling. A missing branch is left to Git, which reports it
 * (or, for a dangling symbolic branch, deletes it; HEAD through it is unborn already).
 */
async function namesHeadBranch(
  runner: ReturnType<typeof repoStateOf>['runner'],
  context: ReturnType<typeof repoStateOf>['context'],
  name: string,
  headTarget: string,
  opts: ExecOpts | undefined,
): Promise<boolean> {
  const signal = opts?.signal;
  // An aborted run reports the abort, not a guard decision made on empty output.
  const run = async (args: string[]) => {
    const result = await runner.run(context, args, { signal });
    if (result.aborted) {
      runner.checkResult(context, args, result);
    }
    return result;
  };
  const expanded = await run(['check-ref-format', '--branch', name]);
  if (expanded.exitCode !== 0 && name.includes('@{')) {
    return true;
  }
  // check-ref-format refuses some names `git branch -d` still takes (such as "HEAD"): use them as
  // they are.
  const branch = expanded.exitCode === 0 ? outputLine(expanded.stdout) : name;
  let candidates = [`refs/heads/${branch}`];
  // A branch that does not resolve (HEAD unborn on it) is left to Git.
  const exists = await run(['show-ref', '--verify', '--quiet', candidates[0] as string]);
  if (exists.exitCode !== 0) {
    return false;
  }
  // The end of HEAD's chain is always a link, even when walking it stops early.
  let links: string[] = [outputLine(headTarget)];
  let current = 'HEAD';
  for (let depth = 0; depth < 10; depth++) {
    const link = await run(['symbolic-ref', '--quiet', '--no-recurse', current]);
    if (link.exitCode === 129) {
      // No --no-recurse: compare the end of the name's chain with the end of HEAD's.
      const end = await run([
        'rev-parse',
        '--quiet',
        '--symbolic-full-name',
        candidates[0] as string,
      ]);
      if (end.exitCode === 0 && outputLine(end.stdout) !== '') {
        candidates.push(outputLine(end.stdout));
      }
      links = [outputLine(headTarget)];
      break;
    }
    if (link.exitCode !== 0) {
      break;
    }
    current = outputLine(link.stdout);
    links.push(current);
  }
  const matches = (): boolean => candidates.some((candidate) => links.includes(candidate));
  if (matches()) {
    return true;
  }
  const config = await run([
    'config',
    '--type=bool',
    '--get-regexp',
    '^core\\.(ignorecase|precomposeunicode)$',
  ]);
  // One line per value from every scope, in order: the last one wins, as in Git.
  const values = new Map<string, string>();
  for (const line of config.stdout.split('\n')) {
    const [key, value] = line.split(' ');
    if (key && value) {
      values.set(key, value);
    }
  }
  // The name resolves although no ref has exactly that name: the file system matched a loose ref
  // in another case or Unicode form, whatever core.ignorecase says, so the names share a file.
  const listed = await run(['for-each-ref', '--format=%(refname)', candidates[0] as string]);
  // A failed listing leaves the spelling unknown: report it rather than guess either way.
  if (listed.exitCode !== 0) {
    runner.checkResult(
      context,
      ['for-each-ref', '--format=%(refname)', candidates[0] as string],
      listed,
    );
  }
  const aliased = !listed.stdout.split('\n').includes(candidates[0] as string);
  let fold = (ref: string): string => ref;
  if (aliased || values.get('core.precomposeunicode') === 'true') {
    const previous = fold;
    fold = (ref) => previous(ref).normalize('NFC');
  }
  if (aliased || values.get('core.ignorecase') === 'true') {
    const previous = fold;
    fold = (ref) => previous(ref).toLowerCase();
  }
  candidates = candidates.map(fold);
  links = links.map(fold);
  return matches();
}
