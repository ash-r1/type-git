import { registerCommandHost } from '../internal/command-host.js';
/**
 * Git implementation - repository-agnostic operations
 */

import type { RuntimeAdapters } from '../core/adapters.js';
import type {
  CloneOpts,
  Git,
  GlobalConfigOperations,
  GlobalLfsOperations,
  InitOpts,
  LsRemoteOpts,
  LsRemoteResult,
} from '../core/git.js';
import type { BareRepo, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts, GitOpenOptions, RawExecOpts, RawResult } from '../core/types.js';
import { GitError } from '../core/types.js';
import { clone } from '../functions/git/clone.js';
import {
  configAdd,
  configGet,
  configGetAll,
  configGetRaw,
  configList,
  configSet,
  configSetRaw,
  configUnset,
  configUnsetRaw,
} from '../functions/git/config.js';
import { init } from '../functions/git/init.js';
import { lfsInstall, lfsUninstall, lfsVersion } from '../functions/git/lfs.js';
import { lsRemote } from '../functions/git/ls-remote.js';
import { open, openBare, openRaw } from '../functions/git/open.js';
import { raw } from '../functions/git/raw.js';
import { version } from '../functions/git/version.js';
import { bindRepo, registerGitState } from '../internal/repo-state.js';
import { compareVersions, parseVersion } from '../internal/version.js';
import { CliRunner, type CliRunnerOptions } from '../runner/cli-runner.js';

/**
 * Default minimum supported Git version.
 *
 * This is the minimum version required when `useLegacyVersion` is false (the default).
 * Use `useLegacyVersion: true` to allow older Git versions (2.25.0+).
 */
export { compareVersions, parseVersion };

export const MIN_GIT_VERSION = '2.30.0';

/**
 * Legacy minimum Git version
 *
 * When `useLegacyVersion: true` is set, this version is used as the minimum.
 * Git 2.25.0 is the default version on Ubuntu 20.04 LTS.
 */
export const LEGACY_GIT_VERSION = '2.25.0';

/**
 * Options for creating a Git instance
 */
export type CreateGitOptions = CliRunnerOptions & {
  /** Runtime adapters (exec, fs) */
  adapters: RuntimeAdapters;
  /**
   * Controls whether to perform a Git version check during initialization.
   * When true, skips the Git version check. When false (default), throws
   * GitError if Git version is below the minimum required version.
   * @default false
   */
  skipVersionCheck?: boolean;
  /**
   * Allow legacy Git versions (2.25.0+) instead of requiring 2.30.0+.
   *
   * Use this for environments with older Git installations such as
   * Ubuntu 20.04 LTS which ships with Git 2.25.1 by default.
   *
   * @default false
   */
  useLegacyVersion?: boolean;
};

/**
 * Git implementation
 */
export class GitImpl implements Git {
  private readonly runner: CliRunner;
  public readonly config: GlobalConfigOperations;
  public readonly lfs: GlobalLfsOperations;

  public constructor(options: CreateGitOptions) {
    this.runner = new CliRunner(options.adapters, options);
    registerCommandHost(this, () => ({
      runner: this.runner,
      context: { type: 'global' },
      inRepository: undefined,
    }));
    registerGitState(this, {
      runner: this.runner,
      adapters: options.adapters,
      cachedVersion: null,
    });

    // Initialize global config operations
    this.config = {
      get: bindRepo(configGet, this),
      getAll: bindRepo(configGetAll, this),
      set: bindRepo(configSet, this),
      add: bindRepo(configAdd, this),
      unset: bindRepo(configUnset, this),
      getRaw: bindRepo(configGetRaw, this) as GlobalConfigOperations['getRaw'],
      setRaw: bindRepo(configSetRaw, this),
      unsetRaw: bindRepo(configUnsetRaw, this),
      list: bindRepo(configList, this),
    };

    // Initialize global LFS operations
    this.lfs = {
      install: bindRepo(lfsInstall, this),
      uninstall: bindRepo(lfsUninstall, this),
      version: bindRepo(lfsVersion, this),
    };
  }

  /**
   * Open an existing worktree repository
   * Throws GitError if the repository is bare.
   */
  public open(path: string, opts?: GitOpenOptions): Promise<WorktreeRepo> {
    return open(this, path, opts);
  }

  /**
   * Open an existing bare repository
   * Throws GitError if the repository is not bare.
   */
  public openBare(path: string, opts?: GitOpenOptions): Promise<BareRepo> {
    return openBare(this, path, opts);
  }

  /**
   * Open an existing repository without type guarantee
   * Returns either WorktreeRepo or BareRepo depending on the repository type.
   */
  public openRaw(path: string, opts?: GitOpenOptions): Promise<WorktreeRepo | BareRepo> {
    return openRaw(this, path, opts);
  }

  /**
   * Clone a repository
   */
  public clone(
    url: string,
    path: string,
    opts: CloneOpts & { bare: true } & ExecOpts,
  ): Promise<BareRepo>;
  public clone(
    url: string,
    path: string,
    opts: CloneOpts & { mirror: true } & ExecOpts,
  ): Promise<BareRepo>;
  public clone(
    url: string,
    path: string,
    opts?: CloneOpts & { bare?: false; mirror?: false } & ExecOpts,
  ): Promise<WorktreeRepo>;
  public clone(
    url: string,
    path: string,
    opts?: CloneOpts & ExecOpts,
  ): Promise<WorktreeRepo | BareRepo>;
  public clone(
    url: string,
    path: string,
    opts?: CloneOpts & ExecOpts,
  ): Promise<WorktreeRepo | BareRepo> {
    return (clone as unknown as (...args: unknown[]) => Promise<WorktreeRepo | BareRepo>)(
      this,
      url,
      path,
      opts,
    );
  }

  /**
   * Initialize a new repository
   */
  public init(path: string, opts: InitOpts & { bare: true } & ExecOpts): Promise<BareRepo>;
  public init(path: string, opts?: InitOpts & { bare?: false } & ExecOpts): Promise<WorktreeRepo>;
  public init(path: string, opts?: InitOpts & ExecOpts): Promise<WorktreeRepo | BareRepo>;
  public init(path: string, opts?: InitOpts & ExecOpts): Promise<WorktreeRepo | BareRepo> {
    return (init as unknown as (...args: unknown[]) => Promise<WorktreeRepo | BareRepo>)(
      this,
      path,
      opts,
    );
  }

  /**
   * List references in a remote repository
   */
  public lsRemote(url: string, opts?: LsRemoteOpts & ExecOpts): Promise<LsRemoteResult> {
    return lsRemote(this, url, opts);
  }

  /**
   * Get git version
   */
  public version(opts?: ExecOpts): Promise<string> {
    return version(this, opts);
  }

  /** Execute a raw Git command without typed argument validation. */
  public raw(argv: string[], opts?: RawExecOpts): Promise<RawResult> {
    return raw(this, argv, opts);
  }
}

/**
 * Create a new Git instance (synchronous, no version check)
 *
 * @param options - Creation options including runtime adapters
 * @returns Git instance
 * @deprecated Use createGit instead for version checking
 */
export function createGitSync(options: CreateGitOptions): Git {
  return new GitImpl(options);
}

/**
 * Create a new Git instance with optional version check
 *
 * @param options - Creation options including runtime adapters
 * @returns Git instance
 * @throws GitError with kind 'UnsupportedGitVersion' if Git version is below minimum
 */
export async function createGit(options: CreateGitOptions): Promise<Git> {
  const git = new GitImpl(options);

  if (!options.skipVersionCheck) {
    const versionString = await git.version();
    const minVersion = options.useLegacyVersion ? LEGACY_GIT_VERSION : MIN_GIT_VERSION;
    if (compareVersions(versionString, minVersion) < 0) {
      throw new GitError(
        'UnsupportedGitVersion',
        `Git version ${versionString} is not supported. Minimum required version is ${minVersion}.`,
        {},
      );
    }
  }

  return git;
}
