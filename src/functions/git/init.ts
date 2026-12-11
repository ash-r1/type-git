import type { InitOpts } from '../../core/git.js';
import { checkedOperand, checkedOptionValue } from '../../core/operands.js';
import { validateOptions } from '../../core/option-rules.js';
import type { BareRepo, WorktreeRepo } from '../../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../../core/types.js';
import { BareRepoImpl } from '../../impl/bare-repo-impl.js';
import { WorktreeRepoImpl } from '../../impl/worktree-repo-impl.js';
import { type GitHandle, gitStateOf } from '../../internal/repo-state.js';
import { compareVersions } from '../../internal/version.js';
import { version } from './version.js';

/**
 * Initialize a new repository
 */
export function init(
  git: GitHandle,
  path: string,
  opts: InitOpts & { bare: true } & ExecOpts,
): Promise<BareRepo>;

export function init(
  git: GitHandle,
  path: string,
  opts?: InitOpts & { bare?: false } & ExecOpts,
): Promise<WorktreeRepo>;

export function init(
  git: GitHandle,
  path: string,
  opts?: InitOpts & ExecOpts,
): Promise<WorktreeRepo | BareRepo>;

export async function init(
  git: GitHandle,
  path: string,
  opts?: InitOpts & ExecOpts,
): Promise<WorktreeRepo | BareRepo> {
  const state = gitStateOf(git);
  const { runner } = state;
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

  // Initial branch (Git 2.28+)
  // Checked before the version gate (which may run git --version): Git < 2.28 sets the branch
  // with symbolic-ref below, and Git refuses an empty separate git dir in every version.
  // Read once so a caller mutating opts during an await cannot bypass the checks.
  const initialBranch = opts?.initialBranch;
  const separateGitDir = opts?.separateGitDir;
  if (initialBranch !== undefined) {
    checkedOptionValue('init', 'initialBranch', initialBranch);
  }
  if (separateGitDir !== undefined) {
    checkedOptionValue('init', 'separateGitDir', separateGitDir);
  }
  if (initialBranch && (await supportsInitialBranch(git))) {
    args.push('--initial-branch', initialBranch);
  }

  // Object format
  if (opts?.objectFormat) {
    args.push('--object-format', opts.objectFormat);
  }

  // Separate git dir
  if (separateGitDir !== undefined) {
    args.push('--separate-git-dir', separateGitDir);
  }

  args.push(checkedOperand('init', 'path', path));

  const destinationExisted = await state.adapters.fs.exists(path);
  const alreadyAborted = opts?.signal?.aborted;
  try {
    await runner.runOrThrow({ type: 'global' }, args, {
      signal: opts?.signal,
      onProgress: opts?.onProgress,
    });

    // For Git < 2.28, manually set initial branch if requested
    if (initialBranch && !(await supportsInitialBranch(git))) {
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
      await state.adapters.fs.deleteDirectory(path);
    }
    throw error;
  }

  if (opts?.bare) {
    return new BareRepoImpl(runner, path);
  }

  return new WorktreeRepoImpl(runner, path);
}

/**
 * Check if Git version supports --initial-branch option (Git 2.28+)
 */
export async function supportsInitialBranch(git: GitHandle): Promise<boolean> {
  const gitVersion = await version(git);
  return compareVersions(gitVersion, '2.28.0') >= 0;
}
