import type { GitContext } from '../../core/context.js';
import type { InitOpts } from '../../core/git.js';
import type { NonEmptyLiteral } from '../../core/literal-values.js';
import { checkedOperand, checkedOptionValue } from '../../core/operands.js';
import { validateOptions } from '../../core/option-rules.js';
import { messageLines } from '../../core/redact.js';
import type { BareRepo, WorktreeRepo } from '../../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../../core/types.js';
import { removeAbortedDestination } from '../../internal/aborted-destination.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../../internal/options-snapshot.js';
import { contextRunner, createBareRepo, createWorktreeRepo } from '../../internal/repo-state.js';

const INIT_OPTION_KEYS = [
  ...optionKeys<InitOpts>({
    bare: true,
    initialBranch: true,
    separateGitDir: true,
    cleanupOnAbort: true,
    template: true,
    shared: true,
    quiet: true,
    objectFormat: true,
    refFormat: true,
  }),
  ...EXEC_OPTION_KEYS,
];

/** The directory to create: Git cannot create an empty path. */
type InitPath<P> = NonEmptyLiteral<P, 'Git cannot create an empty path'>;

/**
 * Initialize a new repository
 *
 * Wraps: `git init <path>`
 *
 * The return type depends on the `bare` option:
 * - `{ bare: true }` → `BareRepo`
 * - Otherwise → `WorktreeRepo`
 */
export function init<P extends string>(
  ctx: GitContext,
  path: InitPath<P>,
  opts: InitOpts & { bare: true } & ExecOpts,
): Promise<BareRepo>;

export function init<P extends string>(
  ctx: GitContext,
  path: InitPath<P>,
  opts?: InitOpts & { bare?: false | undefined } & ExecOpts,
): Promise<WorktreeRepo>;

export function init<P extends string>(
  ctx: GitContext,
  path: InitPath<P>,
  opts?: InitOpts & ExecOpts,
): Promise<WorktreeRepo | BareRepo>;

export async function init(
  ctx: GitContext,
  path: string,
  options?: InitOpts & ExecOpts,
): Promise<WorktreeRepo | BareRepo> {
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, INIT_OPTION_KEYS);
  const baseRunner = contextRunner(ctx);
  const runner = baseRunner.forCall(opts?.env);
  validateOptions('init', opts);
  if (path === '') {
    throw new GitArgumentError('init: path must not be empty; Git cannot create an empty path.');
  }
  const args = ['init'];

  // Quiet mode
  if (opts?.quiet) {
    args.push('--quiet');
  }

  // Repository type
  if (opts?.bare) {
    args.push('--bare');
  }

  // Template
  // An empty template is forwarded: Git then copies no templates, unlike the default.
  if (opts?.template !== undefined) {
    args.push('--template', opts.template);
  }

  // Sharing
  if (opts?.shared !== undefined) {
    if (typeof opts.shared === 'boolean') {
      if (opts.shared) {
        args.push('--shared');
      }
    } else if (typeof opts.shared === 'number') {
      args.push(`--shared=${opts.shared.toString(8)}`);
    } else {
      args.push(`--shared=${opts.shared}`);
    }
  }

  // Initial branch (Git 2.28+; older Git falls back to symbolic-ref below). Git refuses an empty
  // separate git dir in every version.
  const initialBranch = opts?.initialBranch;
  const separateGitDir = opts?.separateGitDir;
  if (initialBranch !== undefined) {
    checkedOptionValue('init', 'initialBranch', initialBranch);
  }
  if (separateGitDir !== undefined) {
    checkedOptionValue('init', 'separateGitDir', separateGitDir);
  }
  // Spliced in just before the path below, so the fallback can drop it.
  const branchArgs = initialBranch ? ['--initial-branch', initialBranch] : [];

  // Object format
  if (opts?.objectFormat) {
    args.push('--object-format', opts.objectFormat);
  }

  if (opts?.refFormat !== undefined) {
    args.push('--ref-format', opts.refFormat);
  }

  // Separate git dir
  if (separateGitDir !== undefined) {
    args.push('--separate-git-dir', separateGitDir);
  }

  const pathOperand = checkedOperand('init', 'path', path);

  const destinationExisted = await ctx.runtime.fs.exists(path);
  const alreadyAborted = opts?.signal?.aborted;
  try {
    try {
      await runner.runOrThrow({ type: 'global' }, [...args, ...branchArgs, pathOperand], {
        signal: opts?.signal,
        onProgress: opts?.onProgress,
      });
    } catch (error) {
      // Git before 2.28 has no --initial-branch: init without it, then point HEAD at the branch.
      // No version probe is needed, and newer Git never takes this path.
      if (!(branchArgs.length > 0 && isUnknownInitialBranchOption(error))) {
        throw error;
      }
      await runner.runOrThrow({ type: 'global' }, [...args, pathOperand], {
        signal: opts?.signal,
        onProgress: opts?.onProgress,
      });
      const context = opts?.bare
        ? { type: 'bare' as const, gitDir: path }
        : { type: 'worktree' as const, workdir: path };
      await runner.runOrThrow(context, ['symbolic-ref', 'HEAD', `refs/heads/${initialBranch}`], {
        signal: opts?.signal,
      });
    }
  } catch (error) {
    // Clean up on abort if cleanupOnAbort is true (default)
    if (
      error instanceof GitError &&
      error.kind === 'Aborted' &&
      opts?.cleanupOnAbort !== false &&
      !destinationExisted &&
      !alreadyAborted
    ) {
      await removeAbortedDestination(ctx.runtime.fs, path);
    }
    throw error;
  }

  if (opts?.bare) {
    return createBareRepo(baseRunner, path);
  }

  return createWorktreeRepo(baseRunner, path);
}

/**
 * Whether Git refused `--initial-branch` as an unknown option (Git before 2.28). Git exits 129
 * for a usage error and names the option on the first line; the wording itself is translated,
 * so only the exit code and the option name are matched.
 */
function isUnknownInitialBranchOption(error: unknown): boolean {
  if (!(error instanceof GitError) || error.kind === 'Aborted' || error.context.exitCode !== 129) {
    return false;
  }
  const firstLine =
    messageLines(error.context.stderr ?? '').find((line) => line.trim() !== '') ?? '';
  return firstLine.includes('initial-branch');
}
