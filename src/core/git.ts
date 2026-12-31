import type { CloneConfig } from './clone-config.js';
import type { CheckedOptions } from './option-rules.js';
/**
 * Core Git interface - repository-agnostic operations
 */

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
    /** Store .git directory at this path instead of inside the repository (not empty) */
    separateGitDir?: string;
    /**
     * Whether to clean up the target directory if the operation is aborted. The removal is
     * best-effort: when it keeps failing (on Windows, files still held open by Git's
     * descendants for longer than about three seconds) the directory is left in place and the
     * call still rejects with `Aborted`, so check it with `exists` before reusing the path.
     * @default true
     */
    cleanupOnAbort?: boolean;

    // New options
    /** Be more verbose */
    verbose?: boolean;
    /**
     * Operate quietly (`--quiet`). With `progress: true` Git still reports the remote's progress
     * ("remote: Counting objects"), but not receiving objects.
     */
    quiet?: boolean;
    /**
     * Report transfer progress (`--progress`); `false` passes `--no-progress`. Git reports it to a
     * pipe only with `--progress` (see `quiet`). Left out, `--progress` is passed when
     * `onProgress` or `onLfsProgress` is given. Updating files after the transfer is reported
     * whatever this says (`quiet` suppresses it), and a clone of a local path copies the objects
     * without a transfer to report (use a `file://` URL for one). Git LFS progress for
     * `onLfsProgress` is asked for separately.
     */
    progress?: boolean;
    /** Reject cloning a shallow repository. Needs Git 2.32 or later. */
    rejectShallow?: boolean;
    /**
     * How to clone a repository given as a local path. `true` passes `--local` (copy or hard-link
     * the object directory, Git's default for a path). `'no'` passes `--no-local`: Git fetches
     * the objects over the transport and writes them into packs, without hard links, as for a
     * `file://` URL; `noHardlinks` and `shared` then have no effect, `depth` and the other shallow
     * options apply, and `filter` is sent to the source (which needs `uploadpack.allowFilter`).
     * `false` passes nothing and leaves Git's default.
     */
    local?: boolean | 'no';
    /** Don't use hard links for local clone */
    noHardlinks?: boolean;
    /**
     * Borrow objects from the source repository through `objects/info/alternates` instead of
     * copying them (`--shared`, local clones only). The clone breaks if the source loses them.
     */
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
    /** Reference repository for object sharing (must not be empty) */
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
    /**
     * Don't clone any tags, and make later fetches not follow them. With `mirror` the
     * `+refs/*:refs/*` refspec copies the tags anyway, so Git gives it no effect there (Git 2.49+
     * records `tagOpt=--no-tags` for every mirror; older Git only stops following tags).
     */
    noTags?: boolean;
    /** Also clone submodules shallowly */
    shallowSubmodules?: boolean;
    /**
     * Config for the new repository, written with `git clone -c`.
     *
     * Only data-only keys are accepted (see `CloneConfigSchema`); a key that can make Git run
     * a program, such as `protocol.ext.allow`, `include.path` or `core.sshCommand`, is refused with
     * `GitArgumentError`. Set trusted values for such keys after cloning with
     * `configSetRaw(repo, key, value)`, or pass them through `raw()` or strict `command()`.
     */
    config?: CloneConfig;
    /** Use IPv4 addresses only */
    ipv4?: boolean;
    /** Use IPv6 addresses only */
    ipv6?: boolean;
    /** A partial clone filter specification (e.g., 'blob:none') */
    filter?: string;
    /** Also apply the partial clone filter to submodules. Needs Git 2.36 or later. */
    alsoFilterSubmodules?: boolean;
    /** Clone submodules from their remote tracking branch */
    remoteSubmodules?: boolean;
    /** Initialize sparse-checkout (clone only root files initially) */
    sparse?: boolean;
    /**
     * Clone only this revision and detach HEAD at it (`--revision`, Git 2.49+). Git creates no
     * local branch, remote-tracking refs or tags. Cannot be combined with `branch` or `mirror`.
     * An empty value is refused: Git would detach HEAD at the remote's default branch instead.
     */
    revision?: string;
    /** Ref storage format of the new repository (`--ref-format`, Git 2.44+; `reftable` 2.45+) */
    refFormat?: 'files' | 'reftable';
    /**
     * Protocol v2 server options (`--server-option=<option>`, repeatable). Each is sent to the
     * server as is; a line feed is refused because it would split the protocol line. Needs
     * protocol v2 (the default since Git 2.26, or `protocol.version=2`): Git exits with an error
     * on protocol v0/v1.
     */
    serverOption?: string | string[];
    /**
     * Download bundles from this URI before fetching from the origin (`--bundle-uri`, Git 2.38+).
     * A failed download only warns. Cannot be combined with `depth`, `shallowSince` or
     * `shallowExclude`. An empty value is refused, because Git ignores it.
     */
    bundleUri?: string;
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
    /**
     * Name of the initial branch (`--initial-branch`). Needs Git 2.28 or later; an older Git
     * refuses the option. There, call `init` without it and then
     * `symbolicRef(repo, 'HEAD', 'refs/heads/<branch>')`.
     */
    initialBranch?: string;
    /** Store .git directory at specified path instead of inside the repository */
    separateGitDir?: string;
    /**
     * Whether to clean up the target directory if the operation is aborted. The removal is
     * best-effort: when it keeps failing (on Windows, files still held open by Git's
     * descendants for longer than about three seconds) the directory is left in place and the
     * call still rejects with `Aborted`, so check it with `exists` before reusing the path.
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
     *   write (0o600) other than 0, 1 and 2. A mode outside the range of a C `int` is refused,
     *   since Git builds read it differently (a 64-bit `long` keeps its low 32 bits, a 32-bit one
     *   saturates it).
     */
    shared?: boolean | 'umask' | 'group' | 'all' | 'world' | 'everybody' | number;
    /** Operate quietly (suppress output) */
    quiet?: boolean;
    /**
     * Specify the hash algorithm to use (sha1 or sha256). Needs Git 2.27 or later; `sha256` needs
     * Git 2.29 or later (Git 2.27 and 2.28 refuse it unless built with SHA-256 enabled).
     */
    objectFormat?: 'sha1' | 'sha256';
    /** Ref storage format of the new repository (`--ref-format`, Git 2.44+; `reftable` 2.45+) */
    refFormat?: 'files' | 'reftable';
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
    /** Sort refs by the given key (e.g., 'version:refname') */
    sort?: string;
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

/**
 * Options for `diffNoIndex`
 */
export type DiffNoIndexOpts = {
  /** Also return the unified patch in `DiffNoIndexResult.patch` (`--patch-with-raw`) */
  patch?: boolean | undefined;
  /** Lines of context in the patch (`-U<n>`); needs `patch` */
  context?: number | undefined;
  /** Treat every file as text in the patch (`--text`); needs `patch` */
  text?: boolean | undefined;
  /**
   * Pair a deleted and an added file as a rename (`-M`, or `-M<n>%` for a minimum similarity from
   * 1 to 100). Off by default whatever `diff.renames` says (`--no-renames`).
   */
  findRenames?: boolean | number | undefined;
};

/** A file that differs, as `diffNoIndex` reports it. */
export type DiffNoIndexEntry = {
  /** `A`dded, `D`eleted, `M`odified (content or mode), `T`ype changed or `R`enamed */
  status: 'A' | 'D' | 'M' | 'T' | 'R';
  /**
   * When two directories are compared, the path below them (the new side for `A` and `R`);
   * when two files are compared, the first path as given, or the second for `A` (a file
   * compared with `/dev/null`).
   */
  path: string;
  /** For `R`, the path below the first directory */
  oldPath?: string;
  /** For `R`, the similarity in percent */
  similarity?: number;
  /** File mode on the first side, such as `100644`; not set for `A` */
  oldMode?: string;
  /** File mode on the second side; not set for `D` */
  newMode?: string;
};

/** The result of `diffNoIndex`. */
export type DiffNoIndexResult = {
  /** Whether the two sides differ (Git's exit code) */
  different: boolean;
  files: DiffNoIndexEntry[];
  /** The unified patch, with `patch` */
  patch?: string;
};

// =============================================================================
// Global LFS Operations
// =============================================================================

/**
 * Options for global LFS install
 *
 * Used with `globalLfsInstall()` for user-level (~/.gitconfig) or
 * system-level (/etc/gitconfig) LFS configuration.
 *
 * @remarks
 * Internally runs `git lfs install` without `--local` flag.
 * For repository-level installation, use `lfsInstall()` instead.
 */
export type GlobalLfsInstallOpts = {
  /** Overwrite existing hooks */
  force?: boolean | undefined;
  /**
   * Install for all users (system-wide)
   *
   * @remarks
   * Internally adds `--system` flag to install to /etc/gitconfig
   * instead of ~/.gitconfig. Requires appropriate permissions.
   */
  system?: boolean | undefined;
  /** Skip smudge filter (don't download during checkout) */
  skipSmudge?: boolean | undefined;
  /** Skip repository setup (only install filters) */
  skipRepo?: boolean | undefined;
  /** Print commands instead of executing */
  manual?: boolean | undefined;
};

/**
 * Options for global LFS uninstall
 *
 * Used with `globalLfsUninstall()` for user-level or system-level
 * LFS configuration removal.
 *
 * @remarks
 * Internally runs `git lfs uninstall` without `--local` flag.
 * For repository-level uninstallation, use `lfsUninstall()` instead.
 */
export type GlobalLfsUninstallOpts = {
  /**
   * Uninstall for all users (system-wide)
   *
   * @remarks
   * Internally adds `--system` flag to modify /etc/gitconfig
   * instead of ~/.gitconfig. Requires appropriate permissions.
   */
  system?: boolean | undefined;
  /** Skip repository cleanup */
  skipRepo?: boolean | undefined;
};

// =============================================================================
// Global Config Operations
// =============================================================================

/**
 * Options for global config list
 */
export type GlobalConfigListOpts = {
  /** Show origin of each value */
  showOrigin?: boolean | undefined;
  /** Show scope of each value */
  showScope?: boolean | undefined;
};
