import { checkedOperand, checkedOptionValue } from '../core/operands.js';
import type {
  SubmoduleAbsorbGitDirsOpts,
  SubmoduleAddOpts,
  SubmoduleDeinitOpts,
  SubmoduleForeachOpts,
  SubmoduleInfo,
  SubmoduleOpts,
  SubmoduleSetBranchOpts,
  SubmoduleStatusOpts,
  SubmoduleSummaryOpts,
  SubmoduleSyncOpts,
  WorktreeRepo,
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { GitArgumentError } from '../core/types.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../internal/options-snapshot.js';
import { repoStateOf } from '../internal/repo-state.js';
import { outputLine, outputLines } from '../parsers/index.js';

/**
 * List submodules
 *
 * Wraps: `git submodule status`
 */
export async function submoduleList(repo: WorktreeRepo, opts?: ExecOpts): Promise<SubmoduleInfo[]> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const result = await runner.run(context, ['submodule', 'status'], {
    signal: opts?.signal,
  });

  if (result.exitCode !== 0) {
    return [];
  }

  const submodules: SubmoduleInfo[] = [];
  // Not trimmed: the first column is a space for an up-to-date submodule, and a path may end in
  // spaces.
  for (const line of outputLines(result.stdout)) {
    // Format: [+-U ]<sha1> <path> (<describe>)
    const match = line.match(/^[ +-U]?([a-f0-9]+) (.+?)(?: \((.+)\))?$/s);
    if (match) {
      const commit = match[1];
      const path = match[2];
      if (commit === undefined || path === undefined) {
        continue;
      }
      // Get URL from .gitmodules
      const urlResult = await runner.run(
        context,
        ['config', '-f', '.gitmodules', '--get', `submodule.${path}.url`],
        { signal: opts?.signal },
      );
      const url = urlResult.exitCode === 0 ? outputLine(urlResult.stdout) : '';

      // Get branch if configured
      const branchResult = await runner.run(
        context,
        ['config', '-f', '.gitmodules', '--get', `submodule.${path}.branch`],
        { signal: opts?.signal },
      );
      const branch = branchResult.exitCode === 0 ? outputLine(branchResult.stdout) : undefined;

      submodules.push({
        name: path,
        path: path,
        url,
        branch,
        commit: commit,
      });
    }
  }

  return submodules;
}

/**
 * Initialize submodules
 *
 * Wraps: `git submodule init`
 */
export async function submoduleInit(
  repo: WorktreeRepo,
  paths?: string[],
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['submodule', 'init'];

  if (paths && paths.length > 0) {
    args.push('--', ...paths);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

const SUBMODULE_UPDATE_KEYS = [
  ...optionKeys<SubmoduleOpts>({
    recursive: true,
    init: true,
    remote: true,
    force: true,
    noFetch: true,
    checkout: true,
    merge: true,
    rebase: true,
    recommendShallow: true,
    reference: true,
    singleBranch: true,
    filter: true,
    requireInit: true,
    depth: true,
    jobs: true,
    dissociate: true,
    refFormat: true,
  }),
  ...EXEC_OPTION_KEYS,
];

/**
 * Update submodules
 *
 * Wraps: `git submodule update`
 */
export async function submoduleUpdate(
  repo: WorktreeRepo,
  options?: SubmoduleOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, SUBMODULE_UPDATE_KEYS);
  await runner.validateFilterOptions(context, 'submoduleUpdate', opts, {
    signal: opts?.signal,
  });
  const args = ['submodule', 'update'];

  if (opts?.init) {
    args.push('--init');
  }

  if (opts?.recursive) {
    args.push('--recursive');
  }

  if (opts?.remote) {
    args.push('--remote');
  }

  if (opts?.force) {
    args.push('--force');
  }

  // New options
  if (opts?.noFetch) {
    args.push('--no-fetch');
  }

  if (opts?.checkout) {
    args.push('--checkout');
  }

  if (opts?.merge) {
    args.push('--merge');
  }

  if (opts?.rebase) {
    args.push('--rebase');
  }

  if (opts?.recommendShallow) {
    args.push('--recommend-shallow');
  }

  // An empty reference is forwarded: `git submodule update --reference=` is accepted.
  if (opts?.reference !== undefined) {
    args.push(`--reference=${opts.reference}`);
  }

  if (opts?.singleBranch) {
    args.push('--single-branch');
  }

  if (opts?.filter !== undefined) {
    args.push(`--filter=${checkedOptionValue('submodule.update', 'filter', opts.filter)}`);
  }

  if (opts?.requireInit) {
    args.push('--require-init');
  }

  if (opts?.depth !== undefined) {
    args.push(`--depth=${opts.depth}`);
  }

  if (opts?.jobs !== undefined) {
    args.push(`--jobs=${opts.jobs}`);
  }

  if (opts?.dissociate) {
    args.push('--dissociate');
  }

  if (opts?.refFormat !== undefined) {
    args.push(
      `--ref-format=${checkedOptionValue('submodule.update', 'refFormat', opts.refFormat)}`,
    );
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Add a submodule
 *
 * Wraps: `git submodule add <url> <path>`
 */
export async function submoduleAdd(
  repo: WorktreeRepo,
  url: string,
  path: string,
  opts?: SubmoduleAddOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['submodule', 'add'];

  if (opts?.branch !== undefined) {
    args.push('-b', checkedOptionValue('submodule.add', 'branch', opts.branch));
  }

  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.name !== undefined) {
    args.push('--name', checkedOptionValue('submodule.add', 'name', opts.name));
  }

  if (opts?.reference !== undefined) {
    args.push('--reference', checkedOptionValue('submodule.add', 'reference', opts.reference));
  }

  if (opts?.depth !== undefined) {
    args.push('--depth', String(opts.depth));
  }

  if (opts?.dissociate) {
    args.push('--dissociate');
  }

  if (opts?.refFormat !== undefined) {
    if (opts.refFormat !== 'files' && opts.refFormat !== 'reftable') {
      throw new GitArgumentError(
        `submodule.add: refFormat must be 'files' or 'reftable', got ${JSON.stringify(opts.refFormat)}.`,
      );
    }
    args.push(`--ref-format=${opts.refFormat}`);
  }

  args.push(
    checkedOperand('submodule.add', 'url', url),
    checkedOperand('submodule.add', 'path', path),
  );

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Deinitialize a submodule
 *
 * Wraps: `git submodule deinit <path>`
 */
export async function submoduleDeinit(
  repo: WorktreeRepo,
  path: string,
  opts?: SubmoduleDeinitOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['submodule', 'deinit'];

  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.all) {
    args.push('--all');
  } else {
    args.push(checkedOperand('submodule.deinit', 'path', path));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Get submodule status
 *
 * Wraps: `git submodule status`
 */
export async function submoduleStatus(
  repo: WorktreeRepo,
  paths?: string[],
  opts?: SubmoduleStatusOpts & ExecOpts,
): Promise<string> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['submodule', 'status'];

  if (opts?.cached) {
    args.push('--cached');
  }

  if (opts?.recursive) {
    args.push('--recursive');
  }

  if (paths && paths.length > 0) {
    args.push('--', ...paths);
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}

/**
 * Get submodule summary
 *
 * Wraps: `git submodule summary`
 */
export async function submoduleSummary(
  repo: WorktreeRepo,
  opts?: SubmoduleSummaryOpts & ExecOpts,
): Promise<string> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  if (opts?.cached && opts.files) {
    throw new GitArgumentError(
      'submodule.summary: cached and files cannot be combined; Git refuses --cached with --files.',
    );
  }
  const args = ['submodule', 'summary'];

  if (opts?.limit !== undefined) {
    args.push('-n', String(opts.limit));
  }

  if (opts?.files) {
    args.push('--files');
  }

  if (opts?.cached) {
    args.push('--cached');
  }

  if (opts?.forStatus) {
    args.push('--for-status');
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}

/**
 * Run a command in each submodule
 *
 * Wraps: `git submodule foreach <command>`
 */
export async function submoduleForeach(
  repo: WorktreeRepo,
  command: string,
  opts?: SubmoduleForeachOpts & ExecOpts,
): Promise<string> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['submodule', 'foreach'];

  if (opts?.recursive) {
    args.push('--recursive');
  }

  args.push(checkedOperand('submodule.foreach', 'command', command));

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  return result.stdout;
}

/**
 * Sync submodule URL configuration
 *
 * Wraps: `git submodule sync`
 */
export async function submoduleSync(
  repo: WorktreeRepo,
  paths?: string[],
  opts?: SubmoduleSyncOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['submodule', 'sync'];

  if (opts?.recursive) {
    args.push('--recursive');
  }

  if (paths && paths.length > 0) {
    args.push('--', ...paths);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Absorb git directories of submodules into the superproject
 *
 * Wraps: `git submodule absorbgitdirs`
 */
export async function submoduleAbsorbGitDirs(
  repo: WorktreeRepo,
  opts?: SubmoduleAbsorbGitDirsOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['submodule', 'absorbgitdirs'];
  if (opts?.paths && opts.paths.length > 0) {
    args.push('--', ...opts.paths);
  }
  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Set the branch for a submodule
 *
 * Wraps: `git submodule set-branch --branch <branch> -- <path>`
 */
export async function submoduleSetBranch(
  repo: WorktreeRepo,
  path: string,
  branch: string,
  opts?: SubmoduleSetBranchOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['submodule', 'set-branch'];

  if (opts?.default) {
    args.push('--default');
  } else {
    args.push('--branch', branch);
  }

  args.push('--', path);

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Set the URL for a submodule
 *
 * Wraps: `git submodule set-url -- <path> <url>`
 */
export async function submoduleSetUrl(
  repo: WorktreeRepo,
  path: string,
  url: string,
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  await runner.runOrThrow(context, ['submodule', 'set-url', '--', path, url], {
    signal: opts?.signal,
  });
}
