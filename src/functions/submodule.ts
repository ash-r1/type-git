import { checkedOperand, checkedOptionValue } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type {
  SubmoduleAbsorbGitDirsOpts,
  SubmoduleAddOpts,
  SubmoduleDeinitOpts,
  SubmoduleForeachOpts,
  SubmoduleInfo,
  SubmoduleOpts,
  SubmoduleSetBranchOpts,
  SubmoduleState,
  SubmoduleStatusOpts,
  SubmoduleSummaryOpts,
  SubmoduleSyncOpts,
  WorktreeRepo,
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { checkedCInt } from '../internal/c-int.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../internal/options-snapshot.js';
import { pathText, plainText } from '../internal/path-bytes.js';
import { repoStateOf } from '../internal/repo-state.js';
import { checkedPathList } from './shared.js';

/**
 * List submodules
 *
 * Wraps: `git submodule status`
 *
 * Each entry is one line of `git submodule status`: the state its first character shows, the
 * commit, the path and, for a checked-out submodule, the describe name Git prints after the path
 * as ` (<describe>)`. Git prints both unquoted, so they are split at the last ` (` (see
 * {@link SubmoduleInfo} for the rare names that cannot be split this way). Names, URLs and
 * branches live in `.gitmodules`; read them with `configGet`/`configList` on that file. A path
 * that holds a newline (possible only through a hand-edited `.gitmodules`) cannot be read from
 * this output: its remainder continues on lines of its own, which reject with a `ParseError`, are
 * skipped when empty, or read as further entries when they look like status lines. A path or
 * describe name that is not valid UTF-8 comes back in Git's C-quoted form (`"s\351"`), as the
 * functions that return file names give such a name, so its bytes can be read back.
 */
export async function submoduleList(repo: WorktreeRepo, opts?: ExecOpts): Promise<SubmoduleInfo[]> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['submodule', 'status'];
  // Git prints the path's bytes as they are; read them so that a path that is not UTF-8 keeps them.
  const result = await runner.runNames(context, args, { signal: opts?.signal });
  runner.checkResult(context, args, { ...result, stdout: plainText(result.stdout) });

  const submodules: SubmoduleInfo[] = [];
  for (const line of result.stdout.split('\n')) {
    if (line === '') {
      continue;
    }
    // Format: <state><object ID> <path>[ (<describe>)]
    const head = /^([ +\-U])([a-f0-9]{40}(?:[a-f0-9]{24})?) /.exec(line);
    const rest = head ? line.slice(head[0].length) : '';
    if (!head || rest === '') {
      // A line that no state starts, such as the rest of a path that holds a newline.
      throw new GitError(
        'ParseError',
        `git submodule status printed an unknown line: ${plainText(line)}`,
        { stdout: plainText(result.stdout) },
      );
    }
    const state = SUBMODULE_STATES[head[1] as string] as SubmoduleState;
    const commit = head[2] as string;
    // A field that is not valid UTF-8 comes back in Git's quoted form, as file names do.
    if (state === 'conflict') {
      // A conflicted gitlink is printed with the null object ID, which names no commit.
      submodules.push({ state, path: pathText(rest) });
    } else if (state === 'uninitialized') {
      submodules.push({ state, commit, path: pathText(rest) });
    } else {
      // print_status (builtin/submodule--helper.c) adds ` (<describe>)` when it finds a name.
      const open = rest.endsWith(')') ? rest.lastIndexOf(' (') : -1;
      submodules.push(
        open > 0
          ? {
              state,
              commit,
              path: pathText(rest.slice(0, open)),
              describe: pathText(rest.slice(open + 2, -1)),
            }
          : { state, commit, path: pathText(rest) },
      );
    }
  }
  return submodules;
}

const SUBMODULE_STATES: Record<string, SubmoduleState> = {
  ' ': 'current',
  '+': 'modified',
  '-': 'uninitialized',
  U: 'conflict',
};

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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['submodule', 'init'];

  const list = paths === undefined ? [] : checkedPathList('submoduleInit', 'paths', paths);
  if (list.length > 0) {
    args.push('--', ...list);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

const SUBMODULE_UPDATE_KEYS = [
  ...optionKeys<SubmoduleOpts>({
    paths: true,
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, SUBMODULE_UPDATE_KEYS);
  const runner = repoRunner.forCall(opts?.env);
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

  // Git reports the progress of cloning and fetching submodules only to a terminal, or with
  // --progress.
  if (opts?.onProgress) {
    args.push('--progress');
  }

  // A string spread into argv would become one path per character, such as `.` for every one.
  const paths =
    opts?.paths === undefined ? [] : checkedPathList('submoduleUpdate', 'paths', opts.paths);
  if (paths.length > 0) {
    args.push('--', ...paths);
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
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

  // Git reports the progress of cloning the submodule only to a terminal, or with --progress.
  // Read once, so a getter gives the argv and the runner the same callback.
  const onProgress = opts?.onProgress;
  if (onProgress) {
    args.push('--progress');
  }

  args.push(
    checkedOperand('submoduleAdd', 'url', url),
    checkedOperand('submoduleAdd', 'path', path),
  );

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress,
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['submodule', 'status'];

  if (opts?.cached) {
    args.push('--cached');
  }

  if (opts?.recursive) {
    args.push('--recursive');
  }

  const list = paths === undefined ? [] : checkedPathList('submoduleStatus', 'paths', paths);
  if (list.length > 0) {
    args.push('--', ...list);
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('submoduleSummary', opts);
  const args = ['submodule', 'summary'];

  if (opts?.limit !== undefined) {
    args.push('-n', String(checkedCInt('submoduleSummary', 'limit', opts.limit)));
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['submodule', 'sync'];

  if (opts?.recursive) {
    args.push('--recursive');
  }

  const list = paths === undefined ? [] : checkedPathList('submoduleSync', 'paths', paths);
  if (list.length > 0) {
    args.push('--', ...list);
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['submodule', 'absorbgitdirs'];
  // A string spread into argv would become one path per character, such as `.` for every one.
  const paths =
    opts?.paths === undefined ? [] : checkedPathList('submoduleAbsorbGitDirs', 'paths', opts.paths);
  if (paths.length > 0) {
    args.push('--', ...paths);
  }
  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Set the branch for a submodule
 *
 * Wraps: `git submodule set-branch --branch <branch> -- <path>`, or
 * `git submodule set-branch --default -- <path>` with `default: true` and an empty branch.
 *
 * @throws GitArgumentError when the branch is empty without `default: true` (Git refuses an empty
 * `--branch`), or when `default: true` comes with a non-empty branch. Git refuses
 * `--default` together with `--branch`; dropping the branch would remove the setting the caller
 * asked to write.
 * @throws GitError kind `NonZeroExit` whose message names the likely causes when
 * `set-branch --default` fails without a message, which Git does when the submodule has no branch
 * set (and, on some Git versions, in a few other cases).
 */
export async function submoduleSetBranch<Branch extends string>(
  repo: WorktreeRepo,
  path: string,
  branch: Branch,
  opts?: SubmoduleSetBranchOpts<NoInfer<Branch>> & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['submodule', 'set-branch'];

  if (opts?.default) {
    if (branch !== '') {
      throw new GitArgumentError(
        `submoduleSetBranch: default removes the branch setting and cannot be combined with branch ${JSON.stringify(branch)}; pass an empty branch with default, or leave default out to set the branch.`,
      );
    }
    args.push('--default');
  } else {
    if (branch === '') {
      throw new GitArgumentError(
        'submoduleSetBranch: branch is empty; pass default: true to remove the branch setting.',
      );
    }
    args.push('--branch', branch);
  }

  args.push('--', path);

  try {
    await runner.runOrThrow(context, args, {
      signal: opts?.signal,
    });
  } catch (error) {
    // `set-branch --default` exits without a message when the submodule has no branch to remove
    // (5 on Git 2.25, 1 on 2.56 and 2.98). Some Git versions also exit silently when the path is not
    // a submodule, the working-tree .gitmodules is missing, or (2.25) the submodule's name differs
    // from its path. Name those causes instead of reporting only the exit code.
    if (
      opts?.default &&
      error instanceof GitError &&
      error.kind === 'NonZeroExit' &&
      typeof error.context.exitCode === 'number' &&
      error.context.signal === undefined &&
      (error.context.stderr ?? '').trim() === ''
    ) {
      throw new GitError(
        error.kind,
        `submoduleSetBranch: git submodule set-branch --default exited with code ${error.context.exitCode} and no message, which it does when the submodule at ${JSON.stringify(path)} has no branch set (or, on some Git versions, when the path is not a submodule, the working-tree .gitmodules is missing, or the submodule's name differs from its path)`,
        error.context,
        error.category,
      );
    }
    throw error;
  }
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
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(context, ['submodule', 'set-url', '--', path, url], {
    signal: opts?.signal,
  });
}
