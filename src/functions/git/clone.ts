import { cloneConfigArgs } from '../../core/clone-config.js';
import type { GitContext } from '../../core/context.js';
import type { CloneOpts } from '../../core/git.js';
import { checkedOperand, checkedOptionValue } from '../../core/operands.js';
import type { BareRepo, WorktreeRepo } from '../../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../../core/types.js';
import { removeAbortedDestination } from '../../internal/aborted-destination.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../../internal/options-snapshot.js';
import { contextRunner, createBareRepo, createWorktreeRepo } from '../../internal/repo-state.js';
import { serverOptionArgs } from '../../internal/transport.js';

const CLONE_OPTION_KEYS = [
  ...optionKeys<CloneOpts>({
    bare: true,
    depth: true,
    branch: true,
    singleBranch: true,
    mirror: true,
    noCheckout: true,
    recurseSubmodules: true,
    separateGitDir: true,
    cleanupOnAbort: true,
    verbose: true,
    quiet: true,
    progress: true,
    rejectShallow: true,
    local: true,
    noHardlinks: true,
    shared: true,
    jobs: true,
    template: true,
    reference: true,
    referenceIfAble: true,
    dissociate: true,
    origin: true,
    shallowSince: true,
    shallowExclude: true,
    noTags: true,
    shallowSubmodules: true,
    config: true,
    ipv4: true,
    ipv6: true,
    filter: true,
    alsoFilterSubmodules: true,
    remoteSubmodules: true,
    sparse: true,
    revision: true,
    refFormat: true,
    serverOption: true,
    bundleUri: true,
  }),
  ...EXEC_OPTION_KEYS,
];

/**
 * Build clone command arguments from options using a data-driven approach
 */
function buildCloneArgs(opts?: CloneOpts): string[] {
  const args: string[] = ['clone'];

  if (!opts) {
    return args;
  }

  // Git accepts both empty values without complaint, but neither does what the option says
  // (checked with Git 2.56.1 and 2.98.0). A plain string type cannot exclude '', so these checks
  // stay at runtime.
  if (opts.revision === '') {
    throw new GitArgumentError(
      "clone: revision must not be empty; Git would detach HEAD at the remote's default branch " +
        'and create no local branch. Leave revision out to clone normally.',
    );
  }
  if (opts.bundleUri === '') {
    throw new GitArgumentError(
      'clone: bundleUri must not be empty; Git ignores an empty --bundle-uri. Leave it out instead.',
    );
  }
  // Git can never resolve an empty reference or separate git directory path.
  for (const key of ['reference', 'separateGitDir'] as const) {
    const value = opts[key];
    if (value !== undefined) {
      checkedOptionValue('clone', key, value);
    }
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
    // `local: 'no'` turns Git's local optimisation for a path off; `false` leaves Git's default.
    if (key === 'local' && opts.local === 'no') {
      args.push('--no-local');
    } else if (opts[key]) {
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
    ['revision', '--revision'],
    ['refFormat', '--ref-format'],
    ['bundleUri', '--bundle-uri'],
  ];

  for (const [key, flag] of stringFlags) {
    const value = opts[key];
    if (value === undefined) {
      continue;
    }
    // A value of another type, such as an array, would otherwise be dropped without a word.
    if (typeof value !== 'string') {
      throw new GitArgumentError(
        `clone: ${key} must be a string (got ${Array.isArray(value) ? 'array' : typeof value}).`,
      );
    }
    args.push(flag, value);
  }

  // Numeric flags
  if (opts.depth !== undefined) {
    args.push('--depth', String(opts.depth));
  }

  if (opts.jobs !== undefined) {
    args.push('--jobs', String(opts.jobs));
  }

  // Special: shallowSince can be Date or string
  // An empty date is passed on; Git then fails ("no commits selected for shallow requests").
  if (opts.shallowSince !== undefined) {
    const since =
      opts.shallowSince instanceof Date ? opts.shallowSince.toISOString() : opts.shallowSince;
    args.push('--shallow-since', since);
  }

  // Special: shallowExclude can be string or array
  if (opts.shallowExclude !== undefined) {
    const excludes = Array.isArray(opts.shallowExclude)
      ? opts.shallowExclude
      : [opts.shallowExclude];
    for (const exclude of excludes) {
      args.push('--shallow-exclude', checkedOptionValue('clone', 'shallowExclude', exclude));
    }
  }

  args.push(...serverOptionArgs(opts.serverOption));

  // Special: config is key-value pairs, limited to data-only keys
  if (opts.config) {
    args.push(...cloneConfigArgs(opts.config));
  }

  return args;
}

/**
 * Clone a repository
 *
 * Wraps: `git clone <url> <path>`
 *
 * The return type depends on the `bare` or `mirror` option:
 * - `{ bare: true }` or `{ mirror: true }` → `BareRepo`
 * - Otherwise → `WorktreeRepo`
 */
export function clone(
  ctx: GitContext,
  url: string,
  path: string,
  opts: CloneOpts & { bare: true } & ExecOpts,
): Promise<BareRepo>;

export function clone(
  ctx: GitContext,
  url: string,
  path: string,
  opts: CloneOpts & { mirror: true } & ExecOpts,
): Promise<BareRepo>;

export function clone(
  ctx: GitContext,
  url: string,
  path: string,
  opts?: CloneOpts & { bare?: false | undefined; mirror?: false | undefined } & ExecOpts,
): Promise<WorktreeRepo>;

export function clone(
  ctx: GitContext,
  url: string,
  path: string,
  opts?: CloneOpts & ExecOpts,
): Promise<WorktreeRepo | BareRepo>;

export async function clone(
  ctx: GitContext,
  url: string,
  path: string,
  options?: CloneOpts & ExecOpts,
): Promise<WorktreeRepo | BareRepo> {
  const baseRunner = contextRunner(ctx);
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, CLONE_OPTION_KEYS);
  const runner = baseRunner.forCall(opts?.env);
  // Check operands before option probes can spawn Git.
  const checkedUrl = checkedOperand('clone', 'url', url);
  const checkedPath = checkedOperand('clone', 'path', path);
  // Config keys are checked here too, before any probe.
  const args = buildCloneArgs(opts);
  await runner.validateFilterOptions({ type: 'global' }, 'clone', opts, {
    signal: opts?.signal,
  });

  // Read the progress option and callbacks once, so a getter gives the argv and the runner the
  // same value. Git reports progress to a pipe only with --progress; an explicit `progress` wins
  // (LFS progress is delivered via stderr too, so onLfsProgress asks for it as well).
  const progress = opts?.progress;
  const onProgress = opts?.onProgress;
  const onLfsProgress = opts?.onLfsProgress;
  if (progress === true || (progress === undefined && (onProgress || onLfsProgress))) {
    args.push('--progress');
  } else if (progress === false) {
    args.push('--no-progress');
  }

  args.push(checkedUrl, checkedPath);

  const destinationExisted = await ctx.runtime.fs.exists(path);
  const alreadyAborted = opts?.signal?.aborted;
  try {
    await runner.runOrThrow({ type: 'global' }, args, {
      signal: opts?.signal,
      onProgress,
      onLfsProgress,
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
    throw error;
  }

  // Return the appropriate repo type
  if (opts?.bare || opts?.mirror) {
    return createBareRepo(baseRunner, path);
  }

  return createWorktreeRepo(baseRunner, path);
}
