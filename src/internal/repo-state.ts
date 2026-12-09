import type { RuntimeAdapters } from '../core/adapters.js';
import type { ExecutionContext, LfsMode } from '../core/types.js';
import { GitArgumentError } from '../core/types.js';
import type { CliRunner } from '../runner/cli-runner.js';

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
};

/** The part of a worktree repository that command functions read directly. */
export type WorktreeRepoHandle = { readonly kind: 'worktree'; readonly workdir: string };

/** The part of a bare repository that command functions read directly. */
export type BareRepoHandle = { readonly kind: 'bare'; readonly gitDir: string };

/** Any opened repository. */
export type RepoHandle = WorktreeRepoHandle | BareRepoHandle;

// A registry symbol rather than a module-local one, so the ESM and CJS builds (and separate entry
// chunks) agree on the key even when loaded as distinct module copies.
const REPO_STATE: unique symbol = Symbol.for('type-git.repo-state');

/** Attach the state to a repository value without adding it to the value's public type. */
export function registerRepoState(target: RepoHandle, state: RepoState): void {
  Object.defineProperty(target, REPO_STATE, { value: state });
}

/**
 * The state of a repository that type-git opened. A value that only looks like a repository
 * (for example a plain `{ kind: 'worktree', workdir }`) has none, so commands refuse it instead of
 * running Git somewhere the caller did not open.
 */
export function repoStateOf(repo: RepoHandle): RepoState {
  const state =
    typeof repo === 'object' && repo !== null
      ? (repo as { [REPO_STATE]?: RepoState })[REPO_STATE]
      : undefined;
  if (state === undefined) {
    throw new GitArgumentError(
      'Expected a repository opened by type-git (open, openBare, openRaw, clone or init)',
    );
  }
  return state;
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
 * The objects can be materialized later via the explicit `repo.lfs.pull()` /
 * `repo.lfs.checkout()` helpers, which use dedicated git-lfs commands and are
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

/** Bind a command function to one repository, for the nested operation objects of the classes. */
export function bindRepo<R, A extends unknown[], T>(
  fn: (target: R, ...args: A) => T,
  repo: R,
): (...args: A) => T {
  return (...args: A) => fn(repo, ...args);
}

/**
 * What repository-independent commands (`clone`, `init`, `open`, `lsRemote`, `version`, global
 * config and LFS) need from a Git client: its runner, the runtime adapters that inspect paths
 * before a repository is opened, and the Git version once it has been read.
 */
export type GitState = {
  readonly runner: CliRunner;
  readonly adapters: RuntimeAdapters;
  /** Mutable: the first `version()` call stores the answer for later calls. */
  cachedVersion: string | null;
};

/** A Git client value whose state type-git registered. */
export type GitHandle = object;

const GIT_STATE: unique symbol = Symbol.for('type-git.git-state');

/** Attach the client state to a Git client value. */
export function registerGitState(target: GitHandle, state: GitState): void {
  Object.defineProperty(target, GIT_STATE, { value: state });
}

/** The state of a Git client that type-git created. */
export function gitStateOf(git: GitHandle): GitState {
  const state =
    typeof git === 'object' && git !== null
      ? (git as { [GIT_STATE]?: GitState })[GIT_STATE]
      : undefined;
  if (state === undefined) {
    throw new GitArgumentError('Expected a Git client created by type-git');
  }
  return state;
}
