import { cloneConfigArgs } from '../../core/clone-config.js';
import type { CloneOpts } from '../../core/git.js';
import { checkedOperand } from '../../core/operands.js';
import type { BareRepo, WorktreeRepo } from '../../core/repo.js';
import { type ExecOpts, GitError } from '../../core/types.js';
import { BareRepoImpl } from '../../impl/bare-repo-impl.js';
import { WorktreeRepoImpl } from '../../impl/worktree-repo-impl.js';
import { type GitHandle, gitStateOf } from '../../internal/repo-state.js';

/**
 * Build clone command arguments from options using a data-driven approach
 */
function buildCloneArgs(opts?: CloneOpts): string[] {
  const args: string[] = ['clone'];

  if (!opts) {
    return args;
  }

  // Boolean flags that just add a flag
  const booleanFlags: [keyof CloneOpts, string][] = [
    ['verbose', '--verbose'],
    ['quiet', '--quiet'],
    ['bare', '--bare'],
    ['mirror', '--mirror'],
    ['rejectShallow', '--reject-shallow'],
    ['singleBranch', '--single-branch'],
    ['noCheckout', '--no-checkout'],
    ['sparse', '--sparse'],
    ['local', '--local'],
    ['noHardlinks', '--no-hardlinks'],
    ['shared', '--shared'],
    ['dissociate', '--dissociate'],
    ['recurseSubmodules', '--recurse-submodules'],
    ['shallowSubmodules', '--shallow-submodules'],
    ['remoteSubmodules', '--remote-submodules'],
    ['noTags', '--no-tags'],
    ['alsoFilterSubmodules', '--also-filter-submodules'],
    ['ipv4', '--ipv4'],
    ['ipv6', '--ipv6'],
  ];

  for (const [key, flag] of booleanFlags) {
    if (opts[key]) {
      args.push(flag);
    }
  }

  // String flags with values
  const stringFlags: [keyof CloneOpts, string][] = [
    ['branch', '--branch'],
    ['reference', '--reference'],
    ['referenceIfAble', '--reference-if-able'],
    ['template', '--template'],
    ['origin', '--origin'],
    ['separateGitDir', '--separate-git-dir'],
    ['filter', '--filter'],
  ];

  for (const [key, flag] of stringFlags) {
    const value = opts[key];
    if (typeof value === 'string') {
      args.push(flag, value);
    }
  }

  // Numeric flags
  if (opts.depth !== undefined) {
    args.push('--depth', String(opts.depth));
  }

  if (opts.jobs !== undefined) {
    args.push('--jobs', String(opts.jobs));
  }

  // Special: shallowSince can be Date or string
  if (opts.shallowSince) {
    const since =
      opts.shallowSince instanceof Date ? opts.shallowSince.toISOString() : opts.shallowSince;
    args.push('--shallow-since', since);
  }

  // Special: shallowExclude can be string or array
  if (opts.shallowExclude) {
    const excludes = Array.isArray(opts.shallowExclude)
      ? opts.shallowExclude
      : [opts.shallowExclude];
    for (const exclude of excludes) {
      args.push('--shallow-exclude', exclude);
    }
  }

  // Special: config is key-value pairs, limited to data-only keys
  if (opts.config) {
    args.push(...cloneConfigArgs(opts.config));
  }

  return args;
}

/**
 * Clone a repository
 */
export function clone(
  git: GitHandle,
  url: string,
  path: string,
  opts: CloneOpts & { bare: true } & ExecOpts,
): Promise<BareRepo>;

export function clone(
  git: GitHandle,
  url: string,
  path: string,
  opts: CloneOpts & { mirror: true } & ExecOpts,
): Promise<BareRepo>;

export function clone(
  git: GitHandle,
  url: string,
  path: string,
  opts?: CloneOpts & { bare?: false; mirror?: false } & ExecOpts,
): Promise<WorktreeRepo>;

export function clone(
  git: GitHandle,
  url: string,
  path: string,
  opts?: CloneOpts & ExecOpts,
): Promise<WorktreeRepo | BareRepo>;

export async function clone(
  git: GitHandle,
  url: string,
  path: string,
  opts?: CloneOpts & ExecOpts,
): Promise<WorktreeRepo | BareRepo> {
  const state = gitStateOf(git);
  const { runner } = state;
  // Check operands before option probes can spawn Git.
  const checkedUrl = checkedOperand('clone', 'url', url);
  const checkedPath = checkedOperand('clone', 'path', path);
  // Config keys are checked here too, before any probe.
  const args = buildCloneArgs(opts);
  await runner.validateFilterOptions({ type: 'global' }, 'clone', opts, {
    signal: opts?.signal,
  });

  // Add progress flag for progress tracking (from ExecOpts).
  // LFS progress is delivered via stderr too, so enable it for onLfsProgress as well.
  if (opts?.onProgress || opts?.onLfsProgress) {
    args.push('--progress');
  }

  args.push(checkedUrl, checkedPath);

  const destinationExisted = await state.adapters.fs.exists(path);
  const alreadyAborted = opts?.signal?.aborted;
  try {
    await runner.runOrThrow({ type: 'global' }, args, {
      signal: opts?.signal,
      onProgress: opts?.onProgress,
      onLfsProgress: opts?.onLfsProgress,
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
      await state.adapters.fs.deleteDirectory(path);
    }
    throw error;
  }

  // Return the appropriate repo type
  if (opts?.bare || opts?.mirror) {
    return new BareRepoImpl(runner, path);
  }

  return new WorktreeRepoImpl(runner, path);
}
