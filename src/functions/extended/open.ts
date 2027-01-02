/**
 * Open functions that run more than one Git process: the untrusted opens, which check the
 * repository's configuration before returning a handle, and `openAnyRepoEx`, which asks Git again
 * for a bare repository it refused under `safe.bareRepository=explicit`.
 */
import type { GitContext } from '../../core/context.js';
import type { BareRepo, WorktreeRepo } from '../../core/repo.js';
import { GitError, type GitOpenOptions } from '../../core/types.js';
import { type OpenMode, openRepository } from '../git/open.js';

const UNTRUSTED_OPEN: OpenMode = { untrusted: true, retryBare: true, bareProbe: false };
const RETRYING_OPEN: OpenMode = { untrusted: false, retryBare: true, bareProbe: false };

/**
 * Open a repository without knowing whether it is bare, asking Git again when it refuses a bare
 * repository under `safe.bareRepository=explicit`.
 *
 * Runs `git -C <path> rev-parse --is-bare-repository`, as `openAnyRepo` does. Only when Git
 * refuses a bare repository under `safe.bareRepository=explicit` does it run the same probe with
 * `-c safe.bareRepository=all` (Git checks that rule before others, such as the owner's) and, if
 * that succeeds, `git --git-dir <path> rev-parse --is-bare-repository`, the explicit form that
 * Git asks for. Any other refusal, such as `detected dubious ownership` (see `safe.directory`),
 * fails with `Not a git repository: <path> (<first fatal: line>)`. Under `sudo`, Git trusts
 * repositories owned by `SUDO_UID`; add it to `inheritEnv` to keep that. The default
 * `inheritEnv` also leaves out other variables that can carry `safe.directory`, such as
 * `XDG_CONFIG_HOME`, `GIT_CONFIG_GLOBAL` and
 * `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_<n>`/`GIT_CONFIG_VALUE_<n>`; add the ones you need.
 *
 * @throws GitError with kind 'NonZeroExit' (`Not a git repository: <path> (...)`) as `openAnyRepo`
 *   does, or `Not an openable repository: <path> (...)` for a non-bare Git directory (such as
 *   `<worktree>/.git`) that Git refuses under `safe.bareRepository=explicit`
 */
export async function openAnyRepoEx(
  ctx: GitContext,
  path: string,
  opts?: GitOpenOptions,
): Promise<WorktreeRepo | BareRepo> {
  return await openRepository('openAnyRepoEx', ctx, path, opts, RETRYING_OPEN);
}

/**
 * Open a worktree repository whose directory was written by someone else.
 *
 * Git takes hooks and configuration from the repository itself, and many configuration keys
 * name a program (`core.fsmonitor`, `diff.<driver>.textconv`, `filter.<driver>.smudge`,
 * `remote.<name>.uploadpack`, ...). The untrusted open functions (`openUntrustedRepo`,
 * `openUntrustedBareRepo`, `openUntrustedAnyRepo`):
 *
 * - run every command of the handle with `-c` overrides that point `core.hooksPath` at a path
 *   that cannot hold hooks, turn off `core.fsmonitor`, refuse the `ext::` transport and set
 *   `safe.bareRepository=explicit`;
 * - fail with `GitError` kind `'UnsafeRepoConfig'` when the repository's own configuration
 *   (`local` and `worktree` scopes, with the files they include) holds any key outside a closed
 *   list of data-only keys, such as core format settings, `branch.<name>.merge` and the
 *   `filter.lfs.*` values that `git lfs install` writes. Remote and submodule URLs must be
 *   `https`, `http`, `ssh`, `git` or scp-style URLs: a local path would point Git at another
 *   repository whose hooks and configuration are not checked. Every populated submodule's
 *   configuration, the Git directories below `modules` (checked out or not) and the
 *   `config.worktree` file of every worktree are checked the same way;
 * - also fail with `'UnsafeRepoConfig'` when the `rebase-merge`, `rebase-apply` or `sequencer`
 *   directory of the repository, of any of its linked worktrees or of a populated submodule is
 *   not empty, since `--continue` would carry out the instructions kept there. Remove that
 *   directory to open the repository again; finishing or aborting the operation with a handle
 *   from `openRepo` would run Git with the repository's own configuration and hooks. They also
 *   fail when the path of the Git directory or a linked worktree's name contains U+FFFD (as a
 *   name that is not valid UTF-8 reads), or the Git directory cannot be read.
 *
 * They run several Git processes: `git --version`, the `rev-parse` probe (asked again as
 * `openAnyRepoEx` does for a bare repository, which `safe.bareRepository=explicit` refuses), a
 * `config --list` for the repository and for each submodule and worktree, and `rev-parse` for
 * the paths they check. The file system adapter must implement `readDirectory`
 * (`CapabilityMissing` otherwise).
 *
 * The configuration is checked once, when the repository is opened, so the directory must not
 * be changed by anyone else while it is in use. Your own global and system configuration and
 * any `credential` or `env` options are trusted as usual, and so is a local path that you pass
 * yourself as a remote. Open a worktree by its top-level directory, not its `.git` directory.
 * Requires Git 2.38 or later (`UnsupportedGitVersion` otherwise). Earlier releases spelled this
 * `openRepo(ctx, path, { untrusted: true })`.
 *
 * @throws GitError with kind 'NotWorktreeRepo' if the repository is bare
 * @throws GitError with kind 'UnsafeRepoConfig' as described above
 */
export async function openUntrustedRepo(
  ctx: GitContext,
  path: string,
  opts?: GitOpenOptions,
): Promise<WorktreeRepo> {
  const repo = await openRepository('openUntrustedRepo', ctx, path, opts, UNTRUSTED_OPEN);
  if (!('workdir' in repo)) {
    throw new GitError(
      'NotWorktreeRepo',
      `Expected worktree repository but found bare repository: ${path}`,
      { gitDir: path },
    );
  }
  return repo;
}

/**
 * Open a bare repository whose directory was written by someone else, with the checks of
 * {@link openUntrustedRepo}. Earlier releases spelled this `openBareRepo(ctx, path, { untrusted: true })`.
 *
 * @throws GitError with kind 'NotBareRepo' if the repository is not bare
 * @throws GitError with kind 'UnsafeRepoConfig' as {@link openUntrustedRepo} describes
 */
export async function openUntrustedBareRepo(
  ctx: GitContext,
  path: string,
  opts?: GitOpenOptions,
): Promise<BareRepo> {
  const repo = await openRepository('openUntrustedBareRepo', ctx, path, opts, UNTRUSTED_OPEN);
  if ('workdir' in repo) {
    throw new GitError(
      'NotBareRepo',
      `Expected bare repository but found worktree repository: ${path}`,
      { workdir: path },
    );
  }
  return repo;
}

/**
 * Open a repository written by someone else without knowing whether it is bare, with the checks
 * of {@link openUntrustedRepo}. Earlier releases spelled this `openAnyRepo(ctx, path, { untrusted: true })`.
 *
 * @throws GitError with kind 'UnsafeRepoConfig' as {@link openUntrustedRepo} describes
 */
export async function openUntrustedAnyRepo(
  ctx: GitContext,
  path: string,
  opts?: GitOpenOptions,
): Promise<WorktreeRepo | BareRepo> {
  return await openRepository('openUntrustedAnyRepo', ctx, path, opts, UNTRUSTED_OPEN);
}
