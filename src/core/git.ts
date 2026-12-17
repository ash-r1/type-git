import type { CloneConfig } from './clone-config.js';
import type { CheckedOptions } from './option-rules.js';
/**
 * Core Git interface - repository-agnostic operations
 */

import type {
  BareRepo,
  ConfigEntry,
  ConfigGetOpts,
  ConfigKey,
  ConfigSchema,
  ConfigSetOpts,
  WorktreeRepo,
} from './repo.js';
import type { ExecOpts, GitOpenOptions, RawExecOpts, RawResult } from './types.js';

/**
 * Options for git clone
 */
export type CloneOpts = CheckedOptions<
  {
    // Existing options
    bare?: boolean;
    depth?: number;
    branch?: string;
    singleBranch?: boolean;
    mirror?: boolean;
    noCheckout?: boolean;
    recurseSubmodules?: boolean;
    /** Store .git directory at specified path instead of inside the repository */
    separateGitDir?: string;
    /**
     * Whether to clean up the target directory if the operation is aborted.
     * @default true
     */
    cleanupOnAbort?: boolean;

    // New options
    /** Be more verbose */
    verbose?: boolean;
    /** Operate quietly (suppress progress reporting) */
    quiet?: boolean;
    /** Reject cloning a shallow repository */
    rejectShallow?: boolean;
    /** Clone from a local repository (use hard links) */
    local?: boolean;
    /** Don't use hard links for local clone */
    noHardlinks?: boolean;
    /** Share objects with a reference repository */
    shared?: boolean;
    /**
     * Number of submodules to clone in parallel
     *
     * `0` lets Git choose the number. With `recurseSubmodules`, Git 2.39 aborts with `BUG()` on
     * `0` (fixed in 2.40), so pass a positive number when the installed Git can be 2.39.
     */
    jobs?: number;
    /** Directory with templates for the new repository */
    template?: string;
    /** Reference repository for object sharing */
    reference?: string;
    /** Reference repository if available (no error if not) */
    referenceIfAble?: string;
    /** Disconnect from reference repository after clone */
    dissociate?: boolean;
    /** Name of the remote (default: origin) */
    origin?: string;
    /** Create a shallow clone with commits since the specified date */
    shallowSince?: string | Date;
    /** Create a shallow clone excluding commits reachable from specified revision */
    shallowExclude?: string | string[];
    /** Don't clone any tags, and make later fetches not follow them */
    noTags?: boolean;
    /** Also clone submodules shallowly */
    shallowSubmodules?: boolean;
    /**
     * Config for the new repository, written with `git clone -c`.
     *
     * Only data-only keys are accepted (see `CloneConfigSchema`); a key that can make Git run
     * a program, such as `protocol.ext.allow`, `include.path` or `core.sshCommand`, is refused with
     * `GitArgumentError`. Set such keys with `repo.config` after cloning, or pass trusted values
     * through `raw()` or strict `command()`.
     */
    config?: CloneConfig;
    /** Use IPv4 addresses only */
    ipv4?: boolean;
    /** Use IPv6 addresses only */
    ipv6?: boolean;
    /** A partial clone filter specification (e.g., 'blob:none') */
    filter?: string;
    /** Also apply the partial clone filter to submodules */
    alsoFilterSubmodules?: boolean;
    /** Clone submodules from their remote tracking branch */
    remoteSubmodules?: boolean;
    /** Initialize sparse-checkout (clone only root files initially) */
    sparse?: boolean;
  },
  'clone'
>;

/**
 * Options for git init
 */
export type InitOpts = CheckedOptions<
  {
    // Existing options
    bare?: boolean;
    initialBranch?: string;
    /** Store .git directory at specified path instead of inside the repository */
    separateGitDir?: string;
    /**
     * Whether to clean up the target directory if the operation is aborted.
     * @default true
     */
    cleanupOnAbort?: boolean;

    // New options
    /** Directory with templates for the new repository */
    template?: string;
    /**
     * Set repository sharing level
     * - 'umask': Use the permissions reported by umask
     * - 'group': Group writable
     * - 'all'/'world'/'everybody': World readable
     * - number: Octal permissions, written in octal. Git refuses a mode without owner read and
     *   write (0o600) other than 0, 1 and 2, and keeps only the low 32 bits of a larger one.
     */
    shared?: boolean | 'umask' | 'group' | 'all' | 'world' | 'everybody' | number;
    /** Operate quietly (suppress output) */
    quiet?: boolean;
    /** Specify the hash algorithm to use (sha1 or sha256) */
    objectFormat?: 'sha1' | 'sha256';
  },
  'init'
>;

/**
 * Options for git ls-remote
 */
export type LsRemoteOpts = CheckedOptions<
  {
    // Existing options
    /** Limit to refs/heads (branches) */
    heads?: boolean;
    /** Limit to refs/tags */
    tags?: boolean;
    /** Show only actual refs (not peeled tags) */
    refs?: boolean;

    // New options
    /** @deprecated Use raw() for this operation or output format. */
    getUrl?: boolean;
    /** Sort refs by the given key (e.g., 'version:refname') */
    sort?: string;
    /** @deprecated Use raw() for this operation or output format. */
    symref?: boolean;
  },
  'lsRemote'
>;

/**
 * Result from git ls-remote
 */
export type LsRemoteResult = {
  refs: Array<{
    hash: string;
    name: string;
  }>;
};

// =============================================================================
// Global LFS Operations
// =============================================================================

/**
 * Options for global LFS install
 *
 * Used with `git.lfs.install()` for user-level (~/.gitconfig) or
 * system-level (/etc/gitconfig) LFS configuration.
 *
 * @remarks
 * Internally runs `git lfs install` without `--local` flag.
 * For repository-level installation, use `repo.lfs.install()` instead.
 */
export type GlobalLfsInstallOpts = {
  /** Overwrite existing hooks */
  force?: boolean;
  /**
   * Install for all users (system-wide)
   *
   * @remarks
   * Internally adds `--system` flag to install to /etc/gitconfig
   * instead of ~/.gitconfig. Requires appropriate permissions.
   */
  system?: boolean;
  /** Skip smudge filter (don't download during checkout) */
  skipSmudge?: boolean;
  /** Skip repository setup (only install filters) */
  skipRepo?: boolean;
  /** Print commands instead of executing */
  manual?: boolean;
};

/**
 * Options for global LFS uninstall
 *
 * Used with `git.lfs.uninstall()` for user-level or system-level
 * LFS configuration removal.
 *
 * @remarks
 * Internally runs `git lfs uninstall` without `--local` flag.
 * For repository-level uninstallation, use `repo.lfs.uninstall()` instead.
 */
export type GlobalLfsUninstallOpts = {
  /**
   * Uninstall for all users (system-wide)
   *
   * @remarks
   * Internally adds `--system` flag to modify /etc/gitconfig
   * instead of ~/.gitconfig. Requires appropriate permissions.
   */
  system?: boolean;
  /** Skip repository cleanup */
  skipRepo?: boolean;
};

/**
 * Global LFS operations
 *
 * Wraps: `git lfs` subcommands for user-level configuration
 *
 * Operates on ~/.gitconfig (user-level) or /etc/gitconfig (system-level).
 * For repository-level LFS operations, use repo.lfs instead.
 */
export interface GlobalLfsOperations {
  /**
   * Install Git LFS hooks globally
   *
   * Wraps: `git lfs install`
   *
   * Sets up the clean and smudge filters under the name "lfs" in the
   * global Git config (~/.gitconfig) or system config (/etc/gitconfig).
   *
   * @example
   * ```typescript
   * // Install globally (to ~/.gitconfig)
   * await git.lfs.install();
   *
   * // Install system-wide (to /etc/gitconfig)
   * await git.lfs.install({ system: true });
   *
   * // Install with skip-smudge (manual LFS pull required)
   * await git.lfs.install({ skipSmudge: true });
   * ```
   */
  install(opts?: GlobalLfsInstallOpts & ExecOpts): Promise<void>;

  /**
   * Uninstall Git LFS hooks globally
   *
   * Wraps: `git lfs uninstall`
   *
   * Removes the clean and smudge filters from global or system config.
   *
   * @example
   * ```typescript
   * // Uninstall from global config
   * await git.lfs.uninstall();
   *
   * // Uninstall from system config
   * await git.lfs.uninstall({ system: true });
   * ```
   */
  uninstall(opts?: GlobalLfsUninstallOpts & ExecOpts): Promise<void>;

  /**
   * Get Git LFS version
   *
   * Wraps: `git lfs version`
   *
   * @returns The version number (e.g. "3.4.0" for "git-lfs/3.4.0 (GitHub; linux amd64; go 1.21.1)"),
   *   as `repo.lfs.version()` returns it
   */
  version(opts?: ExecOpts): Promise<string>;
}

// =============================================================================
// Global Config Operations
// =============================================================================

/**
 * Options for global config list
 */
export type GlobalConfigListOpts = {
  /** Show origin of each value */
  showOrigin?: boolean;
  /** Show scope of each value */
  showScope?: boolean;
};

/**
 * Global config operations
 *
 * Wraps: `git config --global` subcommands
 *
 * Operates on ~/.gitconfig (user-level configuration).
 * Uses the same typed ConfigSchema as repository-level config.
 */
export interface GlobalConfigOperations {
  /**
   * Get a typed global config value
   *
   * Wraps: `git config --global --get <key>`
   *
   * @returns Config value or undefined if not set
   */
  get<K extends ConfigKey>(key: K, opts?: ExecOpts): Promise<ConfigSchema[K] | undefined>;

  /**
   * Get all values for a typed multi-valued global config key
   *
   * Wraps: `git config --global --get-all <key>`
   */
  getAll<K extends ConfigKey>(key: K, opts?: ExecOpts): Promise<ConfigSchema[K][]>;

  /**
   * Set a typed global config value
   *
   * Wraps: `git config --global <key> <value>`
   */
  set<K extends ConfigKey>(key: K, value: ConfigSchema[K], opts?: ExecOpts): Promise<void>;

  /**
   * Add a value to a typed multi-valued global config key
   *
   * Wraps: `git config --global --add <key> <value>`
   */
  add<K extends ConfigKey>(key: K, value: ConfigSchema[K], opts?: ExecOpts): Promise<void>;

  /**
   * Unset a typed global config value
   *
   * Wraps: `git config --global --unset <key>`
   */
  unset<K extends ConfigKey>(key: K, opts?: ExecOpts): Promise<void>;

  /**
   * Get a raw global config value (for arbitrary keys)
   *
   * Wraps: `git config --global --get <key>`
   *
   * @returns Config value or undefined if not set
   */
  getRaw(key: string, opts: ConfigGetOpts & { all: true } & ExecOpts): Promise<string[]>;
  getRaw(
    key: string,
    opts?: ConfigGetOpts & { all?: false } & ExecOpts,
  ): Promise<string | undefined>;
  getRaw(key: string, opts?: ConfigGetOpts & ExecOpts): Promise<string | string[] | undefined>;

  /**
   * Set a raw global config value (for arbitrary keys)
   *
   * Wraps: `git config --global <key> <value>`
   */
  setRaw(key: string, value: string, opts?: ConfigSetOpts & ExecOpts): Promise<void>;

  /**
   * Unset a raw global config value (for arbitrary keys)
   *
   * Wraps: `git config --global --unset <key>`
   */
  unsetRaw(key: string, opts?: ExecOpts): Promise<void>;

  /**
   * List all global config values
   *
   * Wraps: `git config --global --list`
   */
  list(opts?: GlobalConfigListOpts & ExecOpts): Promise<ConfigEntry[]>;
}

/**
 * Main Git interface for repository-agnostic operations
 *
 * Provides type-safe wrappers for Git commands that don't require a repository context.
 * Each method corresponds to a specific Git CLI command.
 */
export interface Git {
  /**
   * Open an existing worktree repository
   *
   * This is the most common use case. Throws GitError if the repository is bare.
   *
   * @param path - Path to the repository working directory
   * @param opts - Environment isolation and credential options
   * @returns WorktreeRepo
   * @throws GitError with kind 'NotWorktreeRepo' if the repository is bare
   * @throws GitError with kind 'NonZeroExit' and message `Not a git repository: <path> (...)` if
   *   `path` is not a repository, including when it does not exist, or (with `probeBare: false`)
   *   if Git refuses to use it from inside
   * @throws GitError with kind 'NonZeroExit' and message `Not an openable repository: <path> (...)`
   *   if `path` is a non-bare Git directory (such as `<worktree>/.git`) that the `git -C <path>`
   *   probe refuses, for example for dubious ownership
   * @throws GitArgumentError if `opts.probeBare` is not a boolean
   */
  open(path: string, opts?: GitOpenOptions): Promise<WorktreeRepo>;

  /**
   * Open an existing bare repository
   *
   * Throws GitError if the repository is not bare.
   *
   * @param path - Path to the bare repository (git-dir)
   * @param opts - Environment isolation and credential options
   * @returns BareRepo
   * @throws GitError with kind 'NotBareRepo' if the repository is not bare
   * @throws GitError with kind 'NonZeroExit' (`Not a git repository: <path> (...)` or
   *   `Not an openable repository: <path> (...)`) on the same conditions as {@link Git.open}
   */
  openBare(path: string, opts?: GitOpenOptions): Promise<BareRepo>;

  /**
   * Open an existing repository without type guarantee
   *
   * Returns either WorktreeRepo or BareRepo depending on the repository type.
   * Use this when you don't know the repository type at compile time.
   * You can use `isWorktree()` or `isBare()` methods for runtime type checking.
   *
   * @param path - Path to the repository (workdir or git-dir)
   * @param opts - Environment isolation and credential options
   * @returns WorktreeRepo or BareRepo depending on repository type
   *
   * @example
   * ```typescript
   * const repo = await git.openRaw('/path/to/repo');
   * if (await repo.isWorktree()) {
   *   // repo is WorktreeRepo at runtime
   *   const status = await (repo as WorktreeRepo).status();
   * } else if (await repo.isBare()) {
   *   // repo is BareRepo at runtime
   *   await (repo as BareRepo).fetch({ remote: 'origin' });
   * }
   * ```
   */
  openRaw(path: string, opts?: GitOpenOptions): Promise<WorktreeRepo | BareRepo>;

  /**
   * Clone a repository
   *
   * Wraps: `git clone <url> <path>`
   *
   * The return type depends on the `bare` or `mirror` option:
   * - `{ bare: true }` or `{ mirror: true }` → `BareRepo`
   * - Otherwise → `WorktreeRepo`
   */
  clone(url: string, path: string, opts: CloneOpts & { bare: true } & ExecOpts): Promise<BareRepo>;
  clone(
    url: string,
    path: string,
    opts: CloneOpts & { mirror: true } & ExecOpts,
  ): Promise<BareRepo>;
  clone(
    url: string,
    path: string,
    opts?: CloneOpts & { bare?: false; mirror?: false } & ExecOpts,
  ): Promise<WorktreeRepo>;
  clone(url: string, path: string, opts?: CloneOpts & ExecOpts): Promise<WorktreeRepo | BareRepo>;

  /**
   * Initialize a new repository
   *
   * Wraps: `git init <path>`
   *
   * The return type depends on the `bare` option:
   * - `{ bare: true }` → `BareRepo`
   * - Otherwise → `WorktreeRepo`
   */
  init(path: string, opts: InitOpts & { bare: true } & ExecOpts): Promise<BareRepo>;
  init(path: string, opts?: InitOpts & { bare?: false } & ExecOpts): Promise<WorktreeRepo>;
  init(path: string, opts?: InitOpts & ExecOpts): Promise<WorktreeRepo | BareRepo>;

  /**
   * List references in a remote repository
   *
   * Wraps: `git ls-remote <url>`
   */
  lsRemote(url: string, opts?: LsRemoteOpts & ExecOpts): Promise<LsRemoteResult>;

  /**
   * Get git version
   *
   * Wraps: `git --version`
   */
  version(opts?: ExecOpts): Promise<string>;

  /**
   * Execute a raw git command (repository-agnostic)
   *
   * Wraps: `git <argv...>`
   *
   * `argv` is passed to Git unchanged and is not checked, so build it only from trusted values.
   * A word from untrusted input can become an option such as `--upload-pack=<command>`.
   * Send untrusted data through `opts.stdin`, or use the high-level API or strict `command()`,
   * which refuse operands that Git would parse as options. `stdin` is only safe for commands that
   * read it as data (such as `hash-object --stdin`); commands that read it as instructions (such
   * as `fast-import` or `update-ref --stdin`) must not receive untrusted input.
   *
   * A non-zero exit is returned in `exitCode`, not thrown, unless `opts.throwOnNonZero` is
   * `true`; then it throws the same {@link GitError} a typed operation would.
   */
  raw(argv: string[], opts?: RawExecOpts): Promise<RawResult>;

  /**
   * Global config operations
   *
   * Wraps: `git config --global` subcommands
   *
   * Operates on ~/.gitconfig (user-level configuration).
   * For repository-level config, use repo.config instead.
   */
  config: GlobalConfigOperations;

  /**
   * Global LFS operations
   *
   * Wraps: `git lfs` subcommands for user-level configuration
   *
   * Operates on ~/.gitconfig (user-level) or /etc/gitconfig (system-level).
   * For repository-level LFS operations, use repo.lfs instead.
   */
  lfs: GlobalLfsOperations;
}
