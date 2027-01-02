import type { GitContext } from '../../core/context.js';
import type { InitOpts } from '../../core/git.js';
import type { NonEmptyLiteral } from '../../core/literal-values.js';
import { checkedOperand, checkedOptionValue } from '../../core/operands.js';
import { validateOptions } from '../../core/option-rules.js';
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
 * Git's usage error for `--initial-branch` before 2.28: the first line of stderr names the option,
 * with the locale's own quotes (`` `initial-branch' `` in English, `« initial-branch »` in French).
 * A later Git that refuses another option names that one there, though its usage lists
 * `--initial-branch`.
 */
const INITIAL_BRANCH_REFUSAL = /^[^\n]*\binitial-branch\b/;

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
  // Git reads the octal mode with strtol into a long and stores it in an int: a 64-bit long keeps
  // the low 32 bits of a larger mode, a 32-bit one saturates it, so builds read it differently.
  // Checked before the option rules, whose reading depends on the platform's long, so the message
  // is the same on every platform.
  const shared = opts?.shared;
  if (typeof shared === 'number' && (shared < -(2 ** 31) || shared > 2 ** 31 - 1)) {
    throw new GitArgumentError(
      `init: shared must be from -0o20000000000 to 0o17777777777; Git builds read ${shared < 0 ? '-' : ''}0o${Math.abs(shared).toString(8)} differently.`,
    );
  }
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

  // Initial branch (Git 2.28+; older Git refuses the option). Git refuses an empty separate git
  // dir in every version.
  const initialBranch = opts?.initialBranch;
  const separateGitDir = opts?.separateGitDir;
  if (initialBranch !== undefined) {
    checkedOptionValue('init', 'initialBranch', initialBranch);
  }
  if (separateGitDir !== undefined) {
    checkedOptionValue('init', 'separateGitDir', separateGitDir);
  }
  if (initialBranch) {
    args.push('--initial-branch', initialBranch);
  }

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
    await runner.runOrThrow({ type: 'global' }, [...args, pathOperand], {
      signal: opts?.signal,
      onProgress: opts?.onProgress,
    });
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
    // Git before 2.28 has no --initial-branch (usage error 129, naming the option on its first
    // line); name what does the same there.
    if (
      initialBranch &&
      error instanceof GitError &&
      error.kind === 'NonZeroExit' &&
      error.context.exitCode === 129 &&
      INITIAL_BRANCH_REFUSAL.test(error.context.stderr ?? '')
    ) {
      error.message +=
        "; Git before 2.28 has no --initial-branch: call init without initialBranch, then symbolicRef(repo, 'HEAD', 'refs/heads/<branch>')";
    }
    throw error;
  }

  if (opts?.bare) {
    return createBareRepo(baseRunner, path);
  }

  return createWorktreeRepo(baseRunner, path);
}
