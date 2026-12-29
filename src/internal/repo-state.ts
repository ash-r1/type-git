import type { GitContext } from '../core/context.js';
import type { BareRepo, Repo, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts, ExecutionContext, LfsMode } from '../core/types.js';
import { GitArgumentError } from '../core/types.js';
import { CliRunner } from '../runner/cli-runner.js';

/**
 * What a command function needs from an opened repository: the runner that spawns Git, the
 * execution context (`git -C <workdir>` or `--git-dir`), and the repository's LFS mode.
 *
 * The state lives behind a registry symbol on the repository value, so the value itself can stay
 * a small handle (`kind` plus its path) and every command can be a standalone function.
 */
export type RepoState = {
  readonly runner: CliRunner;
  readonly context: ExecutionContext;
  /** Mutable: `setLfsMode()` changes it for every later command on the same repository. */
  lfsMode: LfsMode;
  /** Whether the repository was opened with `literalPathspecs: true`. */
  readonly literalPathspecs?: boolean;
};

// A registry symbol rather than a module-local one, so the ESM and CJS builds (and separate entry
// chunks) agree on the key even when loaded as distinct module copies.
const REPO_STATE: unique symbol = Symbol.for('type-git.repo-state');

/** Attach the state to a repository value without adding it to the value's public type. */
export function registerRepoState(target: Repo, state: RepoState): void {
  Object.defineProperty(target, REPO_STATE, { value: state });
}

/**
 * Whether `value` itself carries registered state. Only the value's own property counts: an object
 * that inherits a handle through its prototype was not created by type-git.
 */
function hasOwnRepoState(value: object): boolean {
  return Object.hasOwn(value, REPO_STATE);
}

/** The functions that create repository handles, named in argument errors. */
const HANDLE_FACTORIES = 'openRepo, openBareRepo, openAnyRepo, clone, init or worktreeAdd';
/** The functions that create worktree handles, named where only a worktree is accepted. */
const WORKTREE_FACTORIES = 'openRepo, openAnyRepo, clone, init or worktreeAdd';

/**
 * The targets a command accepts, named when it is given something else: any repository handle
 * (the commands that also run without a worktree, such as `fetch`), a worktree handle (the
 * commands typed for `WorktreeRepo`, such as `status`), a context or any handle (`raw`,
 * `lsRemote`, `command`), or a context or a worktree handle (`lfsVersion`).
 */
export type AcceptedTarget =
  | 'repository'
  | 'worktree'
  | 'repositoryOrContext'
  | 'worktreeOrContext';

/**
 * The state of a repository that type-git opened. A value that only looks like a repository
 * (for example a plain `{ kind: 'worktree', workdir }`, a spread copy, or an object whose prototype
 * is a handle) has none of its own, so commands refuse it instead of running Git somewhere the
 * caller did not open.
 *
 * `accepts` names the targets of the calling command, so that the error names them all.
 */
export function repoStateOf(repo: Repo, accepts: AcceptedTarget = 'repository'): RepoState {
  const state =
    typeof repo === 'object' && repo !== null && hasOwnRepoState(repo)
      ? (repo as { [REPO_STATE]?: RepoState })[REPO_STATE]
      : undefined;
  if (state === undefined) {
    throw new GitArgumentError(invalidRepoMessage(repo, accepts));
  }
  return state;
}

function invalidRepoMessage(value: unknown, accepts: AcceptedTarget): string {
  const [kind, factories] =
    accepts === 'worktree' || accepts === 'worktreeOrContext'
      ? ['worktree handle', WORKTREE_FACTORIES]
      : ['repository handle', HANDLE_FACTORIES];
  if (accepts === 'repositoryOrContext' || accepts === 'worktreeOrContext') {
    return (
      `Expected a GitContext (an object with a runtime, see createContext()) or a ${kind} ` +
      `created by type-git (${factories})`
    );
  }
  if (typeof value === 'object' && value !== null && 'runtime' in value) {
    return (
      `Expected a ${kind} but got a GitContext; open the repository first, for ` +
      'example with openRepo(ctx, path)'
    );
  }
  return `Expected a ${kind} created by type-git (${factories})`;
}

/**
 * Per-command environment overrides derived from the configured LFS mode.
 *
 * When the repository was opened (or reconfigured) with an object-form LFS
 * mode requesting `skipSmudge` and/or `skipDownload`, working-tree-populating
 * operations (checkout, switch, reset, merge, pull, rebase, restore) run with
 * `GIT_LFS_SKIP_SMUDGE=1`. Git then leaves LFS pointer files in place instead
 * of downloading their contents during the implicit checkout.
 *
 * The objects can be materialized later via the explicit `lfsPull()` /
 * `lfsCheckout()` functions, which use dedicated git-lfs commands and are
 * not affected by `GIT_LFS_SKIP_SMUDGE`.
 *
 * Returns `undefined` for the `'enabled'` / `'disabled'` string modes so the
 * runner environment is left untouched.
 */
export function lfsModeEnv(state: RepoState): Record<string, string> | undefined {
  const mode = state.lfsMode;
  if (typeof mode === 'object' && (mode.skipSmudge === true || mode.skipDownload === true)) {
    return { GIT_LFS_SKIP_SMUDGE: '1' };
  }
  return undefined;
}

/**
 * The runner a context describes. A new runner per call keeps the context a plain value: the
 * runner only copies the settings, so building one is cheap and nothing outlives the call.
 */
export function contextRunner(ctx: GitContext): CliRunner {
  if (
    typeof ctx !== 'object' ||
    ctx === null ||
    typeof ctx.runtime?.exec?.spawn !== 'function' ||
    typeof ctx.runtime.fs !== 'object' ||
    ctx.runtime.fs === null
  ) {
    throw new GitArgumentError(
      typeof ctx === 'object' && ctx !== null && hasOwnRepoState(ctx)
        ? 'Expected a GitContext but got a repository handle; pass the context instead (see ' +
            'createContext())'
        : 'Expected a GitContext: an object whose runtime has exec and fs adapters (see ' +
            'createContext())',
    );
  }
  return new CliRunner(ctx.runtime, ctx);
}

/** Create a worktree repository value whose commands run through `runner`. */
export function createWorktreeRepo(
  runner: CliRunner,
  workdir: string,
  lfsMode: LfsMode = 'enabled',
  literalPathspecs = false,
): WorktreeRepo {
  const repo = { kind: 'worktree', workdir } as WorktreeRepo;
  registerRepoState(repo, {
    runner,
    context: { type: 'worktree', workdir },
    lfsMode,
    literalPathspecs,
  });
  return Object.freeze(repo);
}

/**
 * A checked copy of an LFS mode: `'enabled'`, `'disabled'`, or an object whose `skipSmudge` and
 * `skipDownload` are booleans when given. A later change to the caller's object has no effect.
 */
export function checkedLfsMode(fn: string, mode: unknown): LfsMode {
  if (mode === 'enabled' || mode === 'disabled') {
    return mode;
  }
  if (typeof mode !== 'object' || mode === null || Array.isArray(mode)) {
    throw new GitArgumentError(`${fn}: lfs must be 'enabled', 'disabled' or an object`);
  }
  const { skipSmudge, skipDownload } = mode as Record<string, unknown>;
  if (skipSmudge !== undefined && typeof skipSmudge !== 'boolean') {
    throw new GitArgumentError(`${fn}: lfs.skipSmudge must be a boolean`);
  }
  if (skipDownload !== undefined && typeof skipDownload !== 'boolean') {
    throw new GitArgumentError(`${fn}: lfs.skipDownload must be a boolean`);
  }
  return Object.freeze({
    ...(skipSmudge === undefined ? {} : { skipSmudge }),
    ...(skipDownload === undefined ? {} : { skipDownload }),
  });
}

/**
 * Create a bare repository value whose commands run through `runner`. The LFS mode and
 * `literalPathspecs` carry over to the worktrees `worktreeAdd` creates from it.
 */
export function createBareRepo(
  runner: CliRunner,
  gitDir: string,
  lfsMode: LfsMode = 'enabled',
  literalPathspecs = false,
): BareRepo {
  const repo = { kind: 'bare', gitDir } as BareRepo;
  registerRepoState(repo, {
    runner,
    context: { type: 'bare', gitDir },
    lfsMode,
    literalPathspecs,
  });
  return Object.freeze(repo);
}

/** Whether a command target is a context rather than a repository. */
export function isGitContext(target: Repo | GitContext): target is GitContext {
  // A repository type-git opened carries its registered state; anything else with a runtime is
  // a context, whatever other keys (even `kind`) it has.
  return (
    typeof target === 'object' && target !== null && !hasOwnRepoState(target) && 'runtime' in target
  );
}

/**
 * The run options of `opts` without the call's `env`: the runner the call got from
 * `forCall(opts.env)` already carries it, and a run option `env` would be applied over type-git's
 * own settings, as `raw()` applies its `env`. `signal`, `onProgress` and `onLfsProgress` are read
 * from `opts` itself, so a getter (one that reads a private field too) or a prototype property
 * still gives its value.
 */
export function withoutCallEnv(opts: ExecOpts | undefined): ExecOpts | undefined {
  if (opts === undefined) {
    return undefined;
  }
  const { signal, onProgress, onLfsProgress } = opts;
  return {
    ...(signal === undefined ? {} : { signal }),
    ...(onProgress === undefined ? {} : { onProgress }),
    ...(onLfsProgress === undefined ? {} : { onLfsProgress }),
  };
}
