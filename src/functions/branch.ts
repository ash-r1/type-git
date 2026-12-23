import {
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
import { repoStateOf } from '../internal/repo-state.js';
import { parseLines } from '../parsers/index.js';

const BRANCH_CREATE_OPTION_KEYS = [
  ...optionKeys<BranchCreateOpts>({
    startPoint: true,
    force: true,
    track: true,
    setUpstreamTo: true,
    createReflog: true,
    recurseSubmodules: true,
  }),
  ...EXEC_OPTION_KEYS,
];

/**
 * The object name atom for `branch.list`, abbreviated as `git branch -v --abbrev=<n>` would show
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
      `branch.list: abbrev must be an integer from -2147483648 to 2147483647 (got ${abbrev})`,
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
 */
export async function branchList(repo: Repo, opts?: BranchOpts & ExecOpts): Promise<BranchInfo[]> {
  const { runner, context } = repoStateOf(repo);
  // A --format replaces the -v/--abbrev columns, so the format carries what they would show.
  const fields = [
    '%(refname:short)',
    branchObjectNameAtom(opts?.abbrev),
    '%(upstream:short)',
    '%(upstream:track,nobracket)',
    '%(HEAD)',
    ...(opts?.verbose ? ['%(contents:subject)'] : []),
  ];
  // A closing NUL ends each record, so a CR that Git prints in the subject (Git 2.25 keeps one at
  // its end) stays apart from a CRLF line ending.
  const args = ['branch', '--list', `--format=${fields.join('%00')}%00`];

  // Existing options
  if (opts?.all) {
    args.push('--all');
  }

  if (opts?.remotes) {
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
    args.push(`--contains=${checkedOptionValue('branch.list', 'contains', opts.contains)}`);
  }

  if (opts?.noContains !== undefined) {
    args.push(`--no-contains=${checkedOptionValue('branch.list', 'noContains', opts.noContains)}`);
  }

  if (opts?.abbrev !== undefined) {
    args.push(`--abbrev=${opts.abbrev}`);
  }

  if (opts?.merged !== undefined) {
    args.push(`--merged=${checkedOptionValue('branch.list', 'merged', opts.merged)}`);
  }

  if (opts?.noMerged !== undefined) {
    args.push(`--no-merged=${checkedOptionValue('branch.list', 'noMerged', opts.noMerged)}`);
  }

  if (opts?.sort !== undefined) {
    args.push(`--sort=${checkedRefSortKey('branch.list', opts.sort)}`);
  }

  if (opts?.pointsAt !== undefined) {
    args.push(`--points-at=${checkedOptionValue('branch.list', 'pointsAt', opts.pointsAt)}`);
  }

  if (opts?.ignoreCase) {
    args.push('--ignore-case');
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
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
        name,
        commit,
        current: head === '*',
        upstream: upstream || undefined,
        gone: trackInfo?.includes('gone'),
        ...(opts?.verbose ? { subject: subject ?? '' } : {}),
      });
    }
  }

  return branches;
}

/**
 * Get current branch name
 *
 * Wraps: `git branch --show-current`
 */
export async function branchCurrent(repo: Repo, opts?: ExecOpts): Promise<string | null> {
  const { runner, context } = repoStateOf(repo);
  const args = ['symbolic-ref', '--quiet', '--short', 'HEAD'];
  const result = await runner.run(context, args, opts);
  if (result.exitCode === 1 && !result.aborted) {
    return null;
  }
  runner.checkResult(context, args, result);
  return result.stdout.trim();
}

/**
 * Create a new branch
 *
 * Wraps: `git branch <name>`
 */
export async function branchCreate(
  repo: Repo,
  name: string,
  options?: BranchCreateOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, BRANCH_CREATE_OPTION_KEYS);
  const args = ['branch'];
  if (opts?.setUpstreamTo && opts.recurseSubmodules) {
    // The upstream would be set in the superproject only, after creating the branch in
    // every submodule; Git itself refuses --set-upstream-to with --recurse-submodules.
    throw new GitArgumentError(
      'branch.create: setUpstreamTo cannot be combined with recurseSubmodules',
    );
  }

  // Existing options
  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.track) {
    args.push('--track');
  }

  // New options
  if (opts?.createReflog) {
    args.push('--create-reflog');
  }

  if (opts?.recurseSubmodules) {
    args.push('--recurse-submodules');
  }

  args.push(checkedOperand('branch.create', 'name', name));
  checkedNewBranchName('branch.create', 'name', name);

  if (opts?.startPoint !== undefined) {
    args.push(checkedRevision('branch.create', 'startPoint', opts.startPoint));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  // --set-upstream-to is its own branch action: Git refuses it together with creation (with
  // a start point) or treats the name as an existing branch, so it runs as a second command.
  if (opts?.setUpstreamTo) {
    await runner.runOrThrow(
      context,
      [
        'branch',
        `--set-upstream-to=${opts.setUpstreamTo}`,
        checkedOperand('branch.create', 'name', name),
      ],
      { signal: opts?.signal },
    );
  }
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
  const { runner, context } = repoStateOf(repo);
  const args = ['branch'];

  if (opts?.remote) {
    args.push('-r');
  }

  if (opts?.force) {
    args.push('-D');
  } else {
    args.push('-d');
  }

  args.push(checkedOperand('branch.delete', 'name', name));

  // In a work tree Git refuses to delete the checked-out branch; in a bare repository it deletes
  // the branch HEAD points to, even with -d, and leaves HEAD unborn. Refuse that here.
  if (context.type === 'bare' && !opts?.remote) {
    const head = await runner.run(context, ['symbolic-ref', '--quiet', 'HEAD'], {
      signal: opts?.signal,
    });
    // Git expands "@{...}" forms (such as "topic@{u}") before deleting, so compare the expansion.
    // rev-parse prints nothing for "@{-N}" when a tag shares the branch name, while Git still
    // deletes the branch: refuse that case. Other names that resolve to nothing are left to Git.
    let full = `refs/heads/${name}`;
    if (head.exitCode === 0 && name.includes('@{')) {
      const resolved = await runner.run(
        context,
        ['rev-parse', '--quiet', '--symbolic-full-name', name],
        { signal: opts?.signal },
      );
      const expansion = resolved.exitCode === 0 ? resolved.stdout.trim() : '';
      full = expansion === '' && name.includes('@{-') ? 'unresolved' : expansion;
    }
    // HEAD may name a symbolic branch that points on to another; deleting either unbirths HEAD.
    // --no-recurse needs Git 2.38, so older Git compares only the end of the chain.
    const direct = await runner.run(context, ['symbolic-ref', '--quiet', '--no-recurse', 'HEAD'], {
      signal: opts?.signal,
    });
    const targets = [head.stdout.trim()];
    if (direct.exitCode === 0) {
      targets.push(direct.stdout.trim());
    }
    // Case folds only where the repository says its file system ignores case; there a loose ref
    // in another case is the same file, so a distinct packed ref in another case is refused too.
    if (head.exitCode === 0 && full !== '' && !targets.includes(full)) {
      const ignoreCase = await runner.run(context, ['config', '--type=bool', 'core.ignorecase'], {
        signal: opts?.signal,
      });
      if (ignoreCase.stdout.trim() === 'true') {
        full = full.toLowerCase();
        targets.splice(0, targets.length, ...targets.map((target) => target.toLowerCase()));
      }
    }
    if (head.exitCode === 0 && full !== '' && (full === 'unresolved' || targets.includes(full))) {
      throw new GitArgumentError(
        `branch.delete: '${name}' may name the branch HEAD points to; deleting it would leave HEAD unborn`,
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
 */
export async function branchRename(
  repo: Repo,
  oldName: string,
  newName: string,
  opts?: BranchRenameOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    [
      'branch',
      opts?.force ? '-M' : '-m',
      checkedOperand('branch.rename', 'oldName', oldName),
      checkedNewBranchName(
        'branch.rename',
        'newName',
        checkedOperand('branch.rename', 'newName', newName),
      ),
    ],
    {
      signal: opts?.signal,
    },
  );
}
