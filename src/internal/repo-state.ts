import type { GitContext } from '../core/context.js';
import type { BareRepo, Repo, WorktreeRepo } from '../core/repo.js';
import type { ExecutionContext, LfsMode } from '../core/types.js';
import { GitArgumentError } from '../core/types.js';
import { BareRepoImpl } from '../impl/bare-repo-impl.js';
import { WorktreeRepoImpl } from '../impl/worktree-repo-impl.js';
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
};

// A registry symbol rather than a module-local one, so the ESM and CJS builds (and separate entry
// chunks) agree on the key even when loaded as distinct module copies.
const REPO_STATE: unique symbol = Symbol.for('type-git.repo-state');

/** Attach the state to a repository value without adding it to the value's public type. */
export function registerRepoState(target: Repo, state: RepoState): void {
  Object.defineProperty(target, REPO_STATE, { value: state });
}

/**
 * The state of a repository that type-git opened. A value that only looks like a repository
 * (for example a plain `{ kind: 'worktree', workdir }`) has none, so commands refuse it instead of
 * running Git somewhere the caller did not open.
 */
export function repoStateOf(repo: Repo): RepoState {
  const state =
    typeof repo === 'object' && repo !== null
      ? (repo as { [REPO_STATE]?: RepoState })[REPO_STATE]
      : undefined;
  if (state === undefined) {
    throw new GitArgumentError(
      'Expected a repository handle created by type-git (openRepo, openBareRepo, openAnyRepo, clone or init)',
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
    throw new GitArgumentError('Expected a GitContext with a runtime (see createContext())');
  }
  return new CliRunner(ctx.runtime, ctx);
}

/**
 * The repository value for a worktree that type-git opened. While the classes remain, this is a
 * class instance: it has the methods of {@link WorktreeRepo} and still works as the handle every
 * command function takes.
 */
export function createWorktreeRepo(
  runner: CliRunner,
  workdir: string,
  lfsMode: LfsMode = 'enabled',
): WorktreeRepo {
  return new WorktreeRepoImpl(runner, workdir, { lfs: lfsMode });
}

/** The repository value for a bare repository that type-git opened (a class instance for now). */
export function createBareRepo(runner: CliRunner, gitDir: string): BareRepo {
  return new BareRepoImpl(runner, gitDir);
}

/** Bind a command function to one target, for the nested operation objects of the classes. */
export function bindRepo<R, A extends unknown[], T>(
  fn: (target: R, ...args: A) => T,
  repo: R,
): (...args: A) => T {
  return (...args: A) => fn(repo, ...args);
}

/** Whether a command target is a context rather than a repository. */
export function isGitContext(target: Repo | GitContext): target is GitContext {
  // A repository type-git opened carries its registered state; anything else with a runtime is
  // a context, whatever other keys (even `kind`) it has.
  return (
    typeof target === 'object' && target !== null && !(REPO_STATE in target) && 'runtime' in target
  );
}
