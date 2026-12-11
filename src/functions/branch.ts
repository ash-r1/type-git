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
  WorktreeRepo,
} from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseLines } from '../parsers/index.js';

/**
 * List branches
 *
 * Wraps: `git branch --list`
 */
export async function branchList(
  repo: WorktreeRepo,
  opts?: BranchOpts & ExecOpts,
): Promise<BranchInfo[]> {
  const { runner, context } = repoStateOf(repo);
  const args = [
    'branch',
    '--list',
    '--format=%(refname:short)%00%(objectname:short)%00%(upstream:short)%00%(upstream:track,nobracket)%00%(HEAD)',
  ];

  // Existing options
  if (opts?.all) {
    args.push('--all');
  }

  if (opts?.remotes) {
    args.push('--remotes');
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
  for (const line of parseLines(result.stdout)) {
    const parts = line.split('\0');
    const name = parts[0];
    const commit = parts[1];
    const upstream = parts[2];
    const trackInfo = parts[3];
    const head = parts[4];
    if (name !== undefined && commit !== undefined) {
      branches.push({
        name,
        commit,
        current: head === '*',
        upstream: upstream || undefined,
        gone: trackInfo?.includes('gone'),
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
export async function branchCurrent(repo: WorktreeRepo, opts?: ExecOpts): Promise<string | null> {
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
  repo: WorktreeRepo,
  name: string,
  opts?: BranchCreateOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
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
  repo: WorktreeRepo,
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
  repo: WorktreeRepo,
  oldName: string,
  newName: string,
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    [
      'branch',
      '-m',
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
