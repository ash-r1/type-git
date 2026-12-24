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
import { GitArgumentError, GitError } from '../core/types.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../internal/options-snapshot.js';
import { repoStateOf } from '../internal/repo-state.js';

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

  if (result.aborted) {
    runner.checkResult(context, ['submodule', 'status'], result);
  }
  if (result.exitCode !== 0 || result.stdout.trim() === '') {
    return [];
  }

  // .gitmodules keys its entries by submodule name, which can differ from the path: read every
  // entry once and look each listed path up by its `path` value.
  const configArgs = ['config', '-z', '-f', '.gitmodules', '--get-regexp', '^submodule\\.'];
  const config = await runner.run(context, configArgs, { signal: opts?.signal });
  // Exit 1 means no .gitmodules entries; other failures leave every URL unknown, as before.
  if (config.aborted) {
    runner.checkResult(context, configArgs, config);
  }
  const entries = new Map<string, { path?: string; url?: string; branch?: string }>();
  // The section whose `path` comes last in the file wins, as in Git.
  const nameOfPath = new Map<string, string>();
  for (const record of config.exitCode === 0 ? config.stdout.split('\0') : []) {
    const newline = record.indexOf('\n');
    const key = newline < 0 ? record : record.slice(0, newline);
    const value = newline < 0 ? '' : record.slice(newline + 1);
    const match = key.match(/^submodule\.(.+)\.(path|url|branch)$/s);
    const name = match?.[1];
    const field = match?.[2] as 'path' | 'url' | 'branch' | undefined;
    // Git ignores a name with a ".." component and a path or URL that reads as an option.
    if (
      name === undefined ||
      field === undefined ||
      name.split(/[/\\]/).includes('..') ||
      (field !== 'branch' && value.startsWith('-'))
    ) {
      continue;
    }
    const entry = entries.get(name) ?? {};
    if (field === 'path') {
      if (entry.path !== undefined && nameOfPath.get(entry.path) === name) {
        nameOfPath.delete(entry.path);
      }
      nameOfPath.set(value, name);
    }
    entry[field] = value;
    entries.set(name, entry);
  }

  // `submodule status` prints paths unquoted and a describe part can hold any tag name, so its
  // lines are read against the gitlink paths of the index, in the same order.
  // ":/" lists the whole index relative to the handle's directory, as `submodule status` does.
  const lsArgs = ['ls-files', '-z', '--stage', '--', ':/'];
  const listed = await runner.run(context, lsArgs, {
    signal: opts?.signal,
    env: { GIT_LITERAL_PATHSPECS: '0' },
  });
  runner.checkResult(context, lsArgs, listed);
  const gitlinks: string[] = [];
  for (const record of listed.stdout.split('\0')) {
    const tab = record.indexOf('\t');
    const path = record.slice(tab + 1);
    // An unmerged gitlink has one index entry per stage and one status line.
    if (record.startsWith('160000 ') && tab > 0 && gitlinks.at(-1) !== path) {
      gitlinks.push(path);
    }
  }

  const submodules: SubmoduleInfo[] = [];
  const stdout = result.stdout;
  let at = 0;
  for (const path of gitlinks) {
    // Format: <state><sha1> <path>[ (<describe>)]; only the " " and "+" states carry a describe
    // part, which holds no newline.
    const head = /^([ +\-U]?)([a-f0-9]+) /.exec(stdout.slice(at));
    const describes = head?.[1] !== '-' && head?.[1] !== 'U';
    const commit = head?.[2];
    const start = at + (head?.[0].length ?? 0);
    if (commit === undefined || !stdout.startsWith(path, start)) {
      continue;
    }
    const end = stdout.indexOf('\n', start + path.length);
    const tail = stdout.slice(start + path.length, end < 0 ? undefined : end).replace(/\r$/, '');
    if (tail !== '' && !(describes && tail.startsWith(' (') && tail.endsWith(')'))) {
      continue;
    }
    at = end < 0 ? stdout.length : end + 1;
    const name = nameOfPath.get(path) ?? path;
    const entry = entries.get(name);
    submodules.push({
      name,
      path,
      // Left out when .gitmodules has no URL for the submodule (or could not be read).
      ...(entry?.url !== undefined ? { url: entry.url } : {}),
      ...(entry?.branch !== undefined ? { branch: entry.branch } : {}),
      commit,
    });
  }

  if (stdout.slice(at).trim() !== '') {
    // The index changed between the two reads, or a line has a form this reader does not know.
    throw new GitError('ParseError', 'git submodule status output does not match the index');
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
    args.push(`--filter=${checkedOptionValue('submoduleUpdate', 'filter', opts.filter)}`);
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
    args.push(`--ref-format=${checkedOptionValue('submoduleUpdate', 'refFormat', opts.refFormat)}`);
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
    args.push('-b', checkedOptionValue('submoduleAdd', 'branch', opts.branch));
  }

  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.name !== undefined) {
    args.push('--name', checkedOptionValue('submoduleAdd', 'name', opts.name));
  }

  if (opts?.reference !== undefined) {
    args.push('--reference', checkedOptionValue('submoduleAdd', 'reference', opts.reference));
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
        `submoduleAdd: refFormat must be 'files' or 'reftable', got ${JSON.stringify(opts.refFormat)}.`,
      );
    }
    args.push(`--ref-format=${opts.refFormat}`);
  }

  args.push(
    checkedOperand('submoduleAdd', 'url', url),
    checkedOperand('submoduleAdd', 'path', path),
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
    args.push(checkedOperand('submoduleDeinit', 'path', path));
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
      'submoduleSummary: cached and files cannot be combined; Git refuses --cached with --files.',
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

  args.push(checkedOperand('submoduleForeach', 'command', command));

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
