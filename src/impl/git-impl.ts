/**
 * Git implementation - repository-agnostic operations
 */

import type { RuntimeAdapters } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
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
import type {
  CredentialConfig,
  ExecOpts,
  GitOpenOptions,
  RawExecOpts,
  RawResult,
} from '../core/types.js';
import { GitError } from '../core/types.js';
import { LEGACY_GIT_VERSION, MIN_GIT_VERSION } from '../functions/git/check-version.js';
import { clone } from '../functions/git/clone.js';
import {
  globalConfigAdd,
  globalConfigGet,
  globalConfigGetAll,
  globalConfigGetRaw,
  globalConfigList,
  globalConfigSet,
  globalConfigSetRaw,
  globalConfigUnset,
  globalConfigUnsetRaw,
} from '../functions/git/config.js';
import { init } from '../functions/git/init.js';
import { globalLfsInstall, globalLfsUninstall, lfsVersionInContext } from '../functions/git/lfs.js';
import { lsRemoteUrl } from '../functions/git/ls-remote.js';
import { openAnyRepo, openBareRepo, openRepo } from '../functions/git/open.js';
import { rawInContext } from '../functions/git/raw.js';
import { rememberClassVersion, version } from '../functions/git/version.js';
import { registerCommandHost } from '../internal/command-host.js';
import { MAX_FALLBACK_DEPTH, snapshotCredential } from '../internal/credential-plan.js';
import { bindRepo } from '../internal/repo-state.js';
import { compareVersions, parseVersion } from '../internal/version.js';
import { CliRunner, type CliRunnerOptions } from '../runner/cli-runner.js';

export { compareVersions, LEGACY_GIT_VERSION, MIN_GIT_VERSION, parseVersion };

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
 * A copy of every level of a credential configuration, its `fallback` chain included, so a
 * later change to any level does not reach the commands. The runner created just before has
 * already refused a chain that is too deep or cyclic; the bound here only keeps the loop finite.
 */
function snapshotCredentialChain(config: CredentialConfig): CredentialConfig {
  const top = snapshotCredential(config);
  let level = top;
  for (let depth = 0; level.fallback !== undefined && depth <= MAX_FALLBACK_DEPTH; depth++) {
    level.fallback = snapshotCredential(level.fallback);
    level = level.fallback;
  }
  return top;
}

/**
 * Git implementation
 */
export class GitImpl implements Git {
  private readonly runner: CliRunner;
  /** The context the command functions run with: this instance's adapters and options. */
  private readonly context: GitContext;
  /** The first `version()` answer, reused by later calls as before the function API. */
  private cachedVersion: string | null = null;
  public readonly config: GlobalConfigOperations;
  public readonly lfs: GlobalLfsOperations;

  public constructor(options: CreateGitOptions) {
    const {
      adapters,
      skipVersionCheck: _skip,
      useLegacyVersion: _legacy,
      ...runnerOptions
    } = options;
    this.runner = new CliRunner(adapters, options);
    // Like the runner, the context keeps the credential configuration as it was at creation.
    const { credential } = runnerOptions;
    this.context = {
      ...runnerOptions,
      ...(credential !== undefined ? { credential: snapshotCredentialChain(credential) } : {}),
      runtime: adapters,
    };
    registerCommandHost(this, () => ({
      runner: this.runner,
      context: { type: 'global' },
      inRepository: undefined,
    }));

    const ctx = this.context;
    this.config = {
      get: bindRepo(globalConfigGet, ctx),
      getAll: bindRepo(globalConfigGetAll, ctx),
      set: bindRepo(globalConfigSet, ctx),
      add: bindRepo(globalConfigAdd, ctx),
      unset: bindRepo(globalConfigUnset, ctx),
      getRaw: bindRepo(globalConfigGetRaw, ctx) as GlobalConfigOperations['getRaw'],
      setRaw: bindRepo(globalConfigSetRaw, ctx),
      unsetRaw: bindRepo(globalConfigUnsetRaw, ctx),
      list: bindRepo(globalConfigList, ctx),
    };

    this.lfs = {
      install: bindRepo(globalLfsInstall, ctx),
      uninstall: bindRepo(globalLfsUninstall, ctx),
      version: bindRepo(lfsVersionInContext, ctx),
    };
  }

  /**
   * Open an existing worktree repository
   * Throws GitError if the repository is bare.
   */
  public open(path: string, opts?: GitOpenOptions): Promise<WorktreeRepo> {
    return openRepo(this.context, path, opts);
  }

  /**
   * Open an existing bare repository
   * Throws GitError if the repository is not bare.
   */
  public openBare(path: string, opts?: GitOpenOptions): Promise<BareRepo> {
    return openBareRepo(this.context, path, opts);
  }

  /**
   * Open an existing repository without type guarantee
   * Returns either WorktreeRepo or BareRepo depending on the repository type.
   */
  public openRaw(path: string, opts?: GitOpenOptions): Promise<WorktreeRepo | BareRepo> {
    return openAnyRepo(this.context, path, opts);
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
    return clone(this.context, url, path, opts);
  }

  /**
   * Initialize a new repository
   */
  public init(path: string, opts: InitOpts & { bare: true } & ExecOpts): Promise<BareRepo>;
  public init(path: string, opts?: InitOpts & { bare?: false } & ExecOpts): Promise<WorktreeRepo>;
  public init(path: string, opts?: InitOpts & ExecOpts): Promise<WorktreeRepo | BareRepo>;
  public init(path: string, opts?: InitOpts & ExecOpts): Promise<WorktreeRepo | BareRepo> {
    return init(this.context, path, opts);
  }

  /**
   * List references in a remote repository
   */
  public lsRemote(url: string, opts?: LsRemoteOpts & ExecOpts): Promise<LsRemoteResult> {
    return lsRemoteUrl(this.context, url, opts);
  }

  /**
   * Get git version. The first answer is cached for later calls on this instance.
   */
  public async version(opts?: ExecOpts): Promise<string> {
    if (this.cachedVersion === null) {
      this.cachedVersion = await version(this.context, opts);
      // Later commands of this client (an untrusted open checks the version) reuse it.
      rememberClassVersion(this.context, this.cachedVersion);
    }
    return this.cachedVersion;
  }

  /** Execute a raw Git command without typed argument validation. */
  public raw(argv: string[], opts?: RawExecOpts): Promise<RawResult> {
    return rawInContext(this.context, argv, opts);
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
