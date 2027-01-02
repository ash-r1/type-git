/**
 * Core type definitions for the type-safe Git wrapper library
 *
 * This module defines:
 * - Progress events (Git and LFS)
 * - Execution options and results
 * - Error types and handling
 * - Runtime capabilities
 * - Output contracts for typed parsing
 * - Branded types for type safety
 */

import type { EnvInheritance } from './env.js';
import {
  hasLocalChangesRefusal,
  hasNotRepository,
  hasRevisionNotFound,
  hasUnresolvedConflict,
} from './error-states.js';
import {
  hasCertificateProblem,
  hasProxyAuthenticationRequired,
  hasRemoteRepositoryNotFound,
} from './http-failure.js';
import { type LfsLockFailure, lfsLockFailure, lfsSubcommand } from './lfs-lock-failure.js';
import { hasPermanentLfsFailure } from './lfs-permanent.js';
import type { NonEmptyRevision } from './literal-values.js';
import { hasLockConflict } from './lock-conflict.js';
import {
  type GitPushRejection,
  parsePorcelainPushRejections,
  parsePushRejections,
} from './push-rejection.js';
import { commandIndex, messageLines, redactArgv, redactMessageUrls, redactText } from './redact.js';
import {
  type FetchRefUpdate,
  type PushRefUpdate,
  parseFetchPorcelain,
  parsePushPorcelain,
} from './transfer-porcelain.js';

// =============================================================================
// Branded Types for Type Safety
// =============================================================================

/**
 * Brand symbol for NonEmptyString
 * @internal
 */
declare const NonEmptyBrand: unique symbol;

/**
 * A string that is guaranteed to be non-empty at the type level.
 *
 * Use the `nonEmpty()` helper function to create NonEmptyString values,
 * or cast string literals directly: `'main' as NonEmptyString`
 *
 * @example
 * ```typescript
 * // Using helper function (recommended for variables)
 * const branch = nonEmpty(userInput);
 * await git.branchCreate(repo, branch);
 *
 * // Casting literals (safe for known values)
 * await checkout(repo, 'main' as NonEmptyString);
 * ```
 */
export type NonEmptyString = string & { readonly [NonEmptyBrand]: never };

/**
 * A string operand type that refuses the literal `''` at compile time.
 *
 * Git never resolves an empty word as a revision (`git reset ''` and `git diff ''` exit 128), and
 * omitting the word runs a different command, so APIs that take an optional revision use this
 * type to reject `''` written in the source. A value typed as plain `string` still compiles and is
 * refused at runtime with `GitArgumentError`; to leave the revision out, pass `undefined`.
 * A union of literals holding `''` is refused too, and a caller generic over the operand
 * (`<S extends string>(s: S)`) compiles like a plain `string`.
 *
 * @example
 * ```typescript
 * await git.reset(repo, 'HEAD~1'); // OK
 * await git.reset(repo); // OK: same as `git reset`
 * await git.reset(repo, ''); // type error
 * ```
 */
export type NonEmptyOperand<T extends string> = NonEmptyRevision<T>;

/**
 * Validates and converts a string to NonEmptyString.
 *
 * @param s - The string to validate
 * @returns The string as NonEmptyString
 * @throws GitArgumentError if the string is empty
 *
 * @example
 * ```typescript
 * const branchName = nonEmpty('feature-branch'); // OK
 * const invalid = nonEmpty(''); // throws GitArgumentError
 * ```
 */
export function nonEmpty(s: string): NonEmptyString {
  if (s === '') {
    throw new GitArgumentError('Empty string is not allowed');
  }
  return s as NonEmptyString;
}

/**
 * Type guard to check if a string is non-empty.
 *
 * @param s - The string to check
 * @returns true if the string is non-empty
 *
 * @example
 * ```typescript
 * const input = getUserInput();
 * if (isNonEmpty(input)) {
 *   await git.branchCreate(repo, input); // input is NonEmptyString here
 * }
 * ```
 */
export function isNonEmpty(s: string): s is NonEmptyString {
  return s !== '';
}

// =============================================================================
// Progress Events (#12: Progress イベントスキーマ確定)
// =============================================================================

/**
 * Progress event for Git operations
 *
 * Parsed from git's stderr progress output like:
 * - "Counting objects: 100% (10/10), done."
 * - "Compressing objects: 100% (8/8), done."
 */
export type GitProgress = {
  /** The phase of the git operation */
  phase: string;
  /** Current progress value */
  current: number;
  /** Total value (null if unknown) */
  total: number | null;
  /** Percentage (null if unknown) */
  percent: number | null;
  /** Raw message from stderr */
  message?: string;
};

/**
 * Progress event for LFS operations (§7.3)
 *
 * Parsed from LFS stderr output when GIT_LFS_FORCE_PROGRESS=1:
 * "Downloading LFS objects:  50% (1/2), 1.2 MB | 500 KB/s"
 */
export type LfsProgress = {
  /** Direction of the transfer */
  direction: 'download' | 'upload' | 'checkout';
  /** Total bytes transferred so far */
  bytesSoFar: number;
  /**
   * Total bytes to transfer, or 0 while unknown. Git LFS prints only the bytes moved so far, so
   * the total is known once every file has finished (then it equals `bytesSoFar`). Use
   * `filesCompleted`/`filesTotal` or `percent` (a share of files, not bytes) for progress.
   */
  bytesTotal: number;
  /** Transfer rate in bytes per second */
  bitrate?: number;
  /** Number of files completed */
  filesCompleted: number;
  /** Total number of files */
  filesTotal: number;
  /** Share of files finished, as a percentage (0-100); Git LFS counts files, not bytes */
  percent: number;
};

// =============================================================================
// Execution Options and Results
// =============================================================================

/**
 * Execution options common to all Git operations
 */
export type ExecOpts = {
  /** AbortSignal for cancellation */
  signal?: AbortSignal | undefined;
  /** Git progress callback (for operations like fetch, push, clone) */
  onProgress?: ((progress: GitProgress) => void) | undefined;
  /** LFS progress callback (for LFS transfer operations) */
  onLfsProgress?: ((progress: LfsProgress) => void) | undefined;
  /**
   * Extra environment variables for this call only. They are laid over the environment that the
   * context and open options resolve (`env`, `inheritEnv`), as the context's own `env` is, and
   * reach every Git process the call starts, internal probes included. They do not persist:
   * a handle the call returns (`clone`, `init`, `worktreeAdd`) runs later commands without them.
   *
   * Settings type-git applies after the context's `env` still hold: untranslated messages
   * (`GIT_TEXTDOMAINDIR`, unless the context sets `localizedMessages`), `home`, `pathPrefix`, and
   * the variables a function sets for its own output (such as `GIT_LITERAL_PATHSPECS` or
   * `GIT_LFS_SKIP_SMUDGE`). `raw()` and `command()` apply their `env` last instead, over all of
   * these. Variables that redirect Git (`GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`, ...) take
   * effect as in Git itself; see the adapters guide. Names must be non-empty, not `__proto__`,
   * and contain neither `=` nor NUL; values must be strings without NUL.
   *
   * @example
   * ```ts
   * await git.fetch(repo, { env: { GIT_SSH_COMMAND: 'ssh -i ~/.ssh/deploy_key' } });
   * ```
   */
  env?: Record<string, string> | undefined;
};

/**
 * Options for `raw()` and `command()` from `type-git/strict` calls.
 *
 * Extends {@link ExecOpts} with standard input, and applies `env` last (see its description).
 */
export type CommandExecOpts = ExecOpts & {
  /**
   * Data written to the command's standard input, which is then closed. A string is written as
   * UTF-8; a `Uint8Array` is written unchanged. Without it, standard input is empty.
   *
   * @example
   * ```ts
   * const { stdout } = await git.raw(repo, ['hash-object', '-w', '--stdin'], { stdin: 'hello\n' });
   * ```
   */
  stdin?: string | Uint8Array | undefined;
  /**
   * Throw a {@link GitError} with kind `StdinWriteFailed` when writing `stdin` failed because
   * Git closed its standard input before reading all of it and Git then exited with 0. A
   * non-zero exit is reported as usual: a returned result carries `stdinError`, while the
   * `NonZeroExit` error thrown with `throwOnNonZero` does not.
   * Default `false`: the write failure is ignored and only reported in the result's
   * `stdinError`, because many commands legitimately stop reading early.
   *
   * A write fails only when Git has already closed its standard input at the time of the write.
   * Input that fits in the pipe or socket buffer (64 KiB to several hundred KiB, depending on the
   * OS and runtime) is usually written in full before that, so it is usually not reported even
   * when Git did not read it. Empty input is never written. The built-in Bun adapter cannot
   * observe write failures, so with it this option never throws. Only a boolean is accepted.
   *
   * @example
   * ```ts
   * await git.raw(repo, ['lfs', 'push', '--stdin', 'origin'], { stdin: oidList, failOnStdinError: true });
   * ```
   */
  failOnStdinError?: boolean | undefined;
  /**
   * Extra environment variables for this call only, applied on top of the environment
   * resolved from context and open options (`env`, `inheritEnv`, `home`, `pathPrefix`).
   * Values here win over those settings, apply to any internal probe the call starts, and do
   * not persist to later calls. Unlike `ExecOpts.env` of the other functions, it is applied after
   * type-git's own settings, so it also replaces `GIT_TEXTDOMAINDIR`, `HOME` and `PATH`. Names
   * must be non-empty, not `__proto__`, and contain neither `=` nor NUL; values must be strings
   * without NUL.
   *
   * @example
   * ```ts
   * await git.raw(repo, ['checkout', 'main'], { env: { GIT_LFS_SKIP_SMUDGE: '1' } });
   * ```
   */
  env?: Record<string, string> | undefined;
};

/**
 * Standard input for the functions that take `pathspecFromFile` (`add`, `checkout` with paths,
 * `commit`, `commitDryRun`, `commitEx`, `reset`, `restore`, `rm`, `stashPush`).
 */
export type PathspecStdinOpts = {
  /**
   * The pathspecs Git reads from standard input with `pathspecFromFile: '-'`, one per line (each
   * ended by NUL with `pathspecFileNul`). A string is written as UTF-8, a `Uint8Array` unchanged.
   *
   * Without `pathspecFileNul`, Git reads a line that starts with `"` in its C-quoted form, so a
   * file name that type-git returned quoted because it is not valid UTF-8 (`"caf\351.txt"`, from
   * `status()`, `diff()` and the like) can be written on its own line as it is. A name that is
   * valid UTF-8 comes back as it is: one that holds a line feed, ends with a carriage return or
   * starts with `"` must be C-quoted before it is written (`JSON.stringify(name)` gives a form Git
   * reads, unless the name holds a control character other than tab, line feed, carriage return,
   * backspace or form feed). With `pathspecFileNul` nothing is unquoted: pass the name's bytes in a
   * `Uint8Array`. Each line is a pathspec, so glob characters and a leading `:` keep their meaning
   * unless the repository was opened with `literalPathspecs` (`stashPush` refuses
   * `pathspecFromFile` on such a repository).
   *
   * Required, and not empty, with `pathspecFromFile: '-'`, and refused without it, with
   * `GitArgumentError` before Git runs (the types accept both): given no input, Git would read no
   * pathspec and act as if none was given (`reset` and `stashPush` take every path, `commit`
   * records the whole index) or fail. Git does the same with an empty file named in
   * `pathspecFromFile`, which type-git passes on without reading.
   */
  stdin?: string | Uint8Array | undefined;
};

/**
 * Options for `raw()`: {@link CommandExecOpts} plus the choice to throw on failure.
 */
export type RawExecOpts = CommandExecOpts & {
  /**
   * Throw a {@link GitError} when Git exits non-zero (or the call is aborted or killed by a
   * signal) instead of returning the result. The error is built the same way as for typed
   * operations: `kind` and `category` come from stderr, and `context` holds `argv`, `exitCode`,
   * `signal`, `stdout`, `stderr`, and `workdir` / `gitDir`. Default `false`: `raw()` returns
   * every result and leaves `exitCode` to the caller. Only a boolean is accepted.
   *
   * Some commands exit with 1 as an answer rather than a failure, such as `diff --exit-code`
   * when there are differences or `config --get` for a missing key. With this option those
   * throw too (kind `NonZeroExit`, often with empty stderr), so leave it off for such commands.
   *
   * @example
   * ```ts
   * const { stdout } = await git.raw(repo, ['rev-parse', 'HEAD'], { throwOnNonZero: true });
   * ```
   */
  throwOnNonZero?: boolean | undefined;
};

/**
 * Result from raw Git command execution
 */
export type GitOutputMode = 'text' | 'bytes';
export type GitOutput<Mode extends GitOutputMode> = Mode extends 'bytes' ? Uint8Array : string;

export type RawResult<Output = string> = {
  /** Standard output */
  stdout: Output;
  /** Standard error */
  stderr: string;
  /** Exit code (0 = success) */
  exitCode: number;
  /** Native termination signal, when supplied by the execution adapter. */
  signal?: string;
  /** Whether the command was aborted via AbortSignal */
  aborted: boolean;
  /**
   * Set when writing `stdin` failed because Git closed its standard input before reading all of
   * it: the adapter's error code or name (`EPIPE`, `EOF` on Windows, `BrokenPipe` on Deno).
   * `exitCode` is still Git's own. The built-in Bun adapter cannot observe this and never sets it.
   * See `failOnStdinError` to throw instead.
   */
  stdinError?: string;
};

// =============================================================================
// Error Types (#13: Abort時の扱い確定)
// =============================================================================

/**
 * Git error kinds
 */
export type GitErrorKind =
  /** Failed to spawn the git process */
  | 'SpawnFailed'
  /** Git exited with non-zero exit code */
  | 'NonZeroExit'
  /** Failed to parse git output */
  | 'ParseError'
  /** Command was aborted via AbortSignal */
  | 'Aborted'
  /** Required capability is missing (e.g., Deno permissions) */
  | 'CapabilityMissing'
  /** Expected a worktree repository but found bare repository */
  | 'NotWorktreeRepo'
  /** Expected a bare repository but found worktree repository */
  | 'NotBareRepo'
  /** Git version is below minimum supported version */
  | 'UnsupportedGitVersion'
  /** A repository opened with an untrusted open function has configuration that can run a program */
  | 'UnsafeRepoConfig'
  /** Git closed standard input before reading all of it, with `failOnStdinError: true` */
  | 'StdinWriteFailed'
  /** Git's text output was longer than a JavaScript string can hold, so Git was stopped */
  | 'OutputTooLarge'
  /** An argument was refused before the requested Git command ran ({@link GitArgumentError}) */
  | 'InvalidArgument';

/**
 * Git error category for error handling (§13.2)
 *
 * Categorizes errors by their nature to enable appropriate handling strategies.
 */
export type GitErrorCategory =
  /** Authentication errors (401, credential related, an ssh key refused, an HTTP proxy's 407) */
  | 'auth'
  /** Network errors (timeout, DNS resolution failure, a connection that broke off, etc.) */
  | 'network'
  /** Merge/rebase conflicts */
  | 'conflict'
  /** LFS-specific errors (storage capacity, transfer failure, etc.) */
  | 'lfs'
  /**
   * Permission errors (directory access, file lock), and a lock server that refused
   * `git lfs lock` or `git lfs unlock` (see {@link GitError.lfsLockFailure})
   */
  | 'permission'
  /** Repository corruption */
  | 'corruption'
  /** Unclassifiable */
  | 'unknown';

/** One internal Git probe recorded on a {@link GitError}. */
export type GitProbeResult = {
  /** Git arguments after the binary and any `-c` overrides. */
  argv: string[];
  exitCode: number;
  signal?: string;
  stderr: string;
};

/** The command and outcome a {@link GitError} reports. */
export type GitErrorContext = {
  argv?: string[];
  workdir?: string;
  gitDir?: string;
  exitCode?: number;
  /** Native termination signal, distinct from AbortSignal cancellation. */
  signal?: string;
  stdout?: string;
  stderr?: string;
  /**
   * Set when `openRepo` / `openAnyRepo` / `openBareRepo` fail: the result of the first probe
   * (`git -C <path> rev-parse ...`), whose stderr usually names the cause, such as
   * `detected dubious ownership`. The top-level `exitCode` and `stderr` are the second
   * probe's (`git --git-dir <path> rev-parse ...`) when it ran and failed, and otherwise
   * the failing probe's: the first one, or its repetition with `safe.bareRepository=all`.
   */
  firstProbe?: GitProbeResult;
};

/** Standard error as Git wrote it, for the checks of a {@link GitError}; not exposed. */
const RAW_STDERR = new WeakMap<object, string>();

/**
 * The stderr Git wrote for `error`, or its redacted copy for an object that is not the error
 * itself (a `Proxy` around it, an object made from the prototype).
 */
function rawStderr(error: GitError): string {
  return RAW_STDERR.get(error) ?? error.context.stderr ?? '';
}

/**
 * The git-lfs lock subcommand (`lock` or `unlock`) a {@link GitError} ran, read from its argv
 * before redaction, which can hide the command (after a Git binary named like `config`).
 */
const LFS_LOCK_SUBCOMMAND = new WeakMap<object, 'lock' | 'unlock' | undefined>();

/** The command a {@link GitError} ran with `--porcelain`, read from its argv before redaction. */
const PORCELAIN_COMMAND = new WeakMap<object, string | undefined>();
/** Whether the error's command was `stash push`, read before redaction. */
const STASH_PUSH = new WeakMap<object, boolean>();

/**
 * Git error with detailed context
 */
export class GitError extends Error {
  /**
   * The command and its outcome. `argv`, `stderr`, `workdir`, `gitDir` (and `firstProbe.argv`
   * and `.stderr`) are copies in which URL user information and `http.extraHeader` values are
   * replaced by `***`; the error message is redacted the same way. `stdout` is kept as it is.
   */
  public readonly context: GitErrorContext;

  public constructor(
    public readonly kind: GitErrorKind,
    message: string,
    context: GitErrorContext = {},
    public readonly category: GitErrorCategory = 'unknown',
  ) {
    super(redactText(message));
    this.name = 'GitError';
    RAW_STDERR.set(this, context.stderr ?? '');
    // Read before redaction, which hides every word after a bare `-c http.extraHeader`
    PORCELAIN_COMMAND.set(this, porcelainCommand(context.argv));
    STASH_PUSH.set(this, isStashPush(context.argv));
    LFS_LOCK_SUBCOMMAND.set(this, context.argv ? lfsSubcommand(context.argv) : undefined);
    this.context = {
      ...context,
      ...(context.argv ? { argv: redactArgv(context.argv) } : {}),
      ...(context.workdir !== undefined ? { workdir: redactMessageUrls(context.workdir) } : {}),
      ...(context.gitDir !== undefined ? { gitDir: redactMessageUrls(context.gitDir) } : {}),
      ...(context.stderr !== undefined ? { stderr: redactText(context.stderr) } : {}),
      ...(context.firstProbe
        ? {
            firstProbe: {
              ...context.firstProbe,
              argv: redactArgv(context.firstProbe.argv),
              stderr: redactText(context.firstProbe.stderr),
            },
          }
        : {}),
    };
  }

  /**
   * Check if the error is retryable (§13.2)
   *
   * Network errors and some LFS errors are typically retryable. Lock conflicts
   * ({@link GitError.isLockConflict}) are not, nor are the LFS errors that fail the same way on
   * every attempt: a server out of space (HTTP 507, as git-lfs 2 and 3 word it for an upload or
   * one object of a batch), an object the server does not have (HTTP 404 for one object of a
   * batch) and a downloaded object whose content does not match its ID, as `git lfs pull`
   * reports it (`category` stays `lfs` for all three).
   */
  public isRetryable(): boolean {
    if (this.category === 'network') {
      return true;
    }
    return (
      this.category === 'lfs' &&
      this.kind === 'NonZeroExit' &&
      !hasPermanentLfsFailure(rawStderr(this))
    );
  }

  /**
   * Check if authentication is needed (§13.2)
   */
  public needsAuthentication(): boolean {
    return this.category === 'auth';
  }

  /**
   * Whether an HTTP proxy refused the request for want of credentials (HTTP 407, Proxy
   * Authentication Required): curl's `The requested URL returned error: 407` for an `http://`
   * URL, or `CONNECT tunnel failed, response 407` (curl before 7.87: `Received HTTP code 407 from
   * proxy after CONNECT`) for `https://`, on Git's own `fatal: unable to access '<url>': ` or
   * `error: RPC failed; ...` line. Such errors have `category` `'auth'`, so
   * {@link GitError.needsAuthentication} is `true` too; this check tells that the credentials the
   * proxy wants are missing or wrong (give them in `http.proxy`, such as
   * `http://<user>@proxy:8080` with a credential helper, or in the proxy environment variables),
   * not the repository's. git-lfs's own proxy failures are `false`. curl's words for an
   * `http://` URL are the same when the server itself (not a proxy) answers 407, so such an
   * answer is `true` as well. A proxy that closes the connection after its 407 to `CONNECT`
   * (curl's `Proxy CONNECT aborted`) gives no status to read, so that failure is `false`.
   */
  public needsProxyAuthentication(): boolean {
    return hasProxyAuthenticationRequired(rawStderr(this));
  }

  /**
   * Whether Git failed because a lock file it needs already exists:
   * `Unable to create '<path>.lock': File exists.` (the index, refs, `packed-refs`, `shallow`
   * and the other files Git locks the same way), `could not lock config file <file>: File exists`,
   * `could not lock '<file>': File exists` (cherry-pick, revert, rebase) or the reftable
   * `cannot lock references`, on one of Git's own `fatal:` / `error:` lines of `stderr`.
   *
   * Another Git process may hold the lock, or an aborted or crashed one may have left it; see
   * "Lock files left by an abort" in docs/adapters.md. {@link GitError.isRetryable} is `false`
   * for these errors: no retry succeeds while a left-over lock stays, and Git already waits a
   * little for some locks itself (such as `core.filesRefLockTimeout` for refs). Retry only when
   * you know another Git process is running. These errors have `category` `'permission'`, as
   * Git's other lock and permission failures do, whichever command and Git release report them,
   * unless `stderr` also holds a message of a category that is checked first, such as a
   * `CONFLICT (content)` line (`'conflict'`). A lock in the remote repository
   * (`remote: error: ...`) does not count.
   */
  public isLockConflict(): boolean {
    return hasLockConflict(rawStderr(this));
  }

  /**
   * Whether Git's HTTPS transport could not verify the server's certificate: remote-curl's
   * `fatal: unable to access '<url>': <reason>` where curl's reason is a certificate it could not
   * verify (`SSL certificate problem: ...` such as a self-signed certificate, an unknown issuer or
   * an expired certificate; a host name the certificate does not name; GnuTLS's `server
   * certificate verification failed.`; Schannel's trust errors), or the server's key not matching
   * `http.pinnedPubkey`. Install the issuer's certificate (or set `http.sslCAInfo`) or fix the URL:
   * new credentials or a retry do not help. `category` stays as it was (`unknown`), and
   * {@link GitError.isRetryable} is `false`.
   *
   * Only Git's HTTPS transport is covered: ssh's host key failures (see the guide) and git-lfs's
   * own TLS errors (`x509: ...`) are `false`. A client certificate curl could not load is `false`
   * too. The server's own text (`remote: ...`) does not count. For a command that reaches more than
   * one remote (`fetch({ all: true })`, a clone or fetch that recurses into submodules), it is
   * `true` when any of them failed this way, and does not say which.
   */
  public isCertificateProblem(): boolean {
    return hasCertificateProblem(rawStderr(this));
  }

  /**
   * Whether Git's HTTP(S) transport found no repository at the URL: remote-curl's
   * `fatal: repository '<url>' not found`, for an HTTP 404 answer to the first request. Many
   * hosting services also answer 404, not 401 or 403, for a repository the credentials may not see,
   * so this also means "no access" there. `category` stays `unknown`, and
   * {@link GitError.isRetryable} is `false`.
   *
   * Only Git's HTTP(S) transport is covered: over ssh a missing repository is the server's own
   * words (see the guide), and git-lfs's 404 for an object is `false`. A local path that is not a
   * repository is {@link GitError.isNotRepository} (for the repository a handle names) or
   * `false`. Git translates this message, so the check is `false` for errors of a context with
   * `localizedMessages: true` whose messages Git translated. For a command that reaches more than
   * one remote (`fetch({ all: true })`, a clone or fetch that recurses into submodules), it is
   * `true` when any of them was not found, even where the others (or the main clone) succeeded,
   * and does not say which.
   */
  public isRemoteRepositoryNotFound(): boolean {
    return hasRemoteRepositoryNotFound(rawStderr(this));
  }

  /**
   * Whether Git refused to start because the index still holds unmerged paths from an earlier
   * conflict: `error: Committing is not possible because you have unmerged files.` (and the same
   * for merging, pulling, cherry-picking, reverting and rebasing; Git before 2.42 words the last as
   * `It is not possible to rebase because ...`), `fatal: Exiting because of an unresolved
   * conflict.`, or checkout's and switch's `error: you need to resolve your current index first`,
   * on one of Git's own lines of `stderr`, and `rebase --continue`'s `You must edit all merge
   * conflicts and then` on standard output after a `<path>: needs merge` line (Git prints the same
   * refusal for unstaged changes with nothing unmerged, which does not count). Resolve the paths (or abort the operation) first.
   * These errors have `category` `'conflict'`, and `message` is the line that names the refused
   * step (`Committing is not possible because you have unmerged files.` for `continue`).
   *
   * `false` for a command that itself stops on conflicts (also `'conflict'`), and for
   * refusals that do not name the unmerged paths this way: `rebase` and `stash` print only
   * `<path>: needs merge` (with `cannot rebase: You have unstaged changes.`), and `switch` while
   * a merge, cherry-pick or rebase is in progress says `cannot switch branch while merging`.
   * Git's English messages are read, so the check is `false` (and `category` `unknown`) for errors
   * of a context with `localizedMessages: true` whose messages Git translated.
   */
  public isUnresolvedConflict(): boolean {
    return hasUnresolvedConflict(rawStderr(this), this.context.stdout ?? '');
  }

  /**
   * Why `lfsLock` or `lfsUnlock` (`git lfs lock`, `git lfs unlock`) failed, when the lock server
   * answered or git-lfs refused on its own: `'lock-refused'` (the server refused the lock: the
   * path is already locked, by the user or someone else, or the user may not lock),
   * `'unlock-refused'` (the server refused the unlock: the lock belongs to someone else and
   * `force` was not set, the ID names no lock, or the user may not unlock), `'no-matching-lock'`
   * (`lfsUnlock` by path found no lock for it) and `'uncommitted-changes'` (git-lfs refuses to
   * unlock a file with uncommitted changes unless `force` is set). `undefined` for other errors,
   * and for a lock server git-lfs could not reach, authenticate with or get an answer from
   * (`category` such as `'network'`, `'auth'` or `'lfs'` for a 5xx or 429 answer, or a TLS
   * failure).
   *
   * git-lfs words these failures itself (`Locking <path> failed: <server message>`, `Lock
   * failed:` in git-lfs 2; `unable to get lock ID: no matching locks found`; `Cannot unlock file
   * with uncommitted changes`); the server's message, which says why it refused (such as
   * `already created lock` for a path that is already locked), is the server's own wording and
   * stays in `message`. The two refusals have `category` `'permission'`; the other two keep
   * `'unknown'`.
   *
   * Two failures look like a refusal and cannot be told from one by what git-lfs prints:
   * - a 5xx or 429 answer that carries the server's own message: git-lfs prints that message
   *   after its prefix (without the `Fatal error:` it adds elsewhere), as it prints a refusal's;
   * - with git-lfs 2, a 429 answer with `Retry-After`, printed as `Lock failed: Error` or
   *   `Unable to unlock <id>: Error`.
   *
   * Both give `'lock-refused'` or `'unlock-refused'`. A 404 answer with git-lfs's default message
   * (`Repository or object not found:`, a server without the locks API) has `category` `'lfs'`
   * and gives `undefined`.
   */
  public lfsLockFailure(): LfsLockFailure | undefined {
    if (this.category !== 'unknown' && this.category !== 'permission') {
      return undefined;
    }
    const subcommand = LFS_LOCK_SUBCOMMAND.get(this);
    // Read from the lines git-lfs wrote as messages, as the category is (trace output left out).
    return subcommand
      ? lfsLockFailure(['git', 'lfs', subcommand], messageLines(rawStderr(this)).join('\n'))
      : undefined;
  }

  /**
   * Whether Git refused because the command would overwrite or remove local changes:
   * `error: Your local changes to the following files would be overwritten by checkout:` (by
   * `merge`, or by another command), `error: The following untracked working tree files would be
   * overwritten by ...:` (or `removed`), `error: Updating the following directories would lose
   * untracked files in them:`, the per-entry forms (`Entry '<path>' not uptodate. Cannot merge.`,
   * `Untracked working tree file '<path>' would be overwritten by merge.`) and the sequencer's
   * `your local changes would be overwritten by cherry-pick.`, on one of Git's own lines of
   * `stderr`. `message` is the refusal with the paths Git lists after it, as Git prints them: a
   * tab before each path, or for merge's own check of staged changes one line of paths after two
   * spaces; the per-entry forms name their path, and the sequencer's form lists none. Git lists
   * every path, so the message can be long. Commit, stash or remove the changes
   * first. The refused command leaves the working tree and the index as they were; `pull`
   * fetches before it merges, so its remote-tracking branches and `FETCH_HEAD` may already be
   * updated.
   *
   * `false` for commands that refuse any uncommitted change without checking what they would
   * overwrite (`rebase` and `pull --rebase`: `cannot rebase: You have unstaged changes.`).
   * `category` is unchanged by this check (`unknown`). Git's English messages are read, so the
   * check is `false` for errors of a context with `localizedMessages: true` whose messages Git
   * translated.
   */
  public wouldOverwriteLocalChanges(): boolean {
    return hasLocalChangesRefusal(rawStderr(this));
  }

  /**
   * Whether Git found no repository to run in: `fatal: not a git repository (or any of the
   * parent directories): .git`, `fatal: not a git repository (or any parent up to mount point
   * <dir>)` at a file system boundary, or `fatal: not a git repository: '<dir>'` for a `GIT_DIR`
   * that names no repository, on one of Git's own lines of `stderr`. `openRepo()` on
   * an existing directory outside any repository reports it this way.
   *
   * `false` when the path does not exist, is not a directory or may not be entered (`openRepo()`
   * then reports `cannot change to '<path>': ...` in `message`, without `stderr` for an absolute
   * path), and for a repository Git refuses to use (`detected dubious ownership` or an unsupported
   * repository format); `openRepo()` then reports Git's reason, not `Not a git repository`. A
   * `.git` file that points to no repository depends on the Git release: Git 2.56 and later report
   * `gitfile does not point to a valid repository` and the check is `false`, while Git 2.55 and
   * earlier report `fatal: not a git repository: <dir>` (`(null)` in place of the directory in
   * 2.54 and 2.55) and the check is `true`. `category` is unchanged by this check (`unknown`). Git's English messages are read, so the check is `false` for errors of a context
   * with `localizedMessages: true` whose messages Git translated.
   */
  public isNotRepository(): boolean {
    return hasNotRepository(rawStderr(this));
  }

  /**
   * Whether the command named a revision, object, branch, remote ref or stash entry that does not
   * exist, on one of Git's own lines of `stderr`: an unknown name or commit ID (`ambiguous
   * argument '<x>': unknown revision or path not in the working tree.`, `bad revision`,
   * `bad object`, `invalid object name`, switch's `invalid reference: <x>`, merge's `<x> - not
   * something we can merge`, rebase's `invalid upstream '<x>'`, branch's `not a valid object
   * name` and `not a valid branch point`, reset's and tag's own wording), `@{<n>}` past the end of
   * a reflog, a branch to delete, rename, copy or track that does not exist, a stash entry that
   * does not exist, a ref that `fetch` cannot find on the remote (`couldn't find remote ref`), and
   * a source that `push` cannot find (`src refspec <x> does not match any`) or a remote branch it
   * cannot delete because it does not exist.
   *
   * `false` for a path that a revision does not contain (`path '<p>' does not exist in '<rev>'`,
   * and `bad revision '<rev>:<p>'`, which Git also prints for a missing `<rev>` there),
   * a pathspec that matches no file (`pathspec '<p>' did not match any file(s)`, which `checkout
   * <x>` also prints for an unknown branch: use `switch`), a remote or repository that does not
   * exist (see `category` `'unknown'`), a branch without an upstream (`no upstream configured`),
   * an empty stash (`No stash entries found.`), and an argument that is both a revision and a
   * file. `ambiguous argument ... unknown revision or path` also stands for a path when the command
   * reads paths without `--`; the functions of type-git that take paths pass them after `--`.
   * A full commit ID that a ref names but whose object was lost (`bad object <id>`) counts too, as
   * Git words it the same way; its `category` is `'corruption'`. `category` is otherwise unchanged
   * by this check (`unknown`). Git's English messages are read, so the check is `false` for errors
   * of a context with `localizedMessages: true` whose messages Git translated.
   *
   * @example
   * ```typescript
   * try {
   *   await switchBranch(repo, name);
   * } catch (e) {
   *   if (e instanceof GitError && e.isRevisionNotFound()) {
   *     await fetch(repo, { remote: 'origin' }); // then try again, or report the unknown name
   *   } else {
   *     throw e;
   *   }
   * }
   * ```
   */
  public isRevisionNotFound(): boolean {
    return hasRevisionNotFound(rawStderr(this));
  }

  /**
   * The refs that a failed `push` reports as rejected (` ! [rejected] main -> main
   * (non-fast-forward)`, ` ! [remote rejected] ...`), read from `stderr`, or with
   * `porcelain: true` from Git's porcelain lines on `stdout` (where `ref` and `source` are full
   * ref names, `refs/heads/main`); empty for any other error. `category` is unchanged by this
   * check: a non-fast-forward rejection stays `unknown`.
   * The remote's messages are copied into these lines, so a remote can also make up entries:
   * treat them as data the remote controls.
   *
   * @example
   * ```typescript
   * try {
   *   await push(repo);
   * } catch (e) {
   *   const rejected = e instanceof GitError ? e.pushRejections() : [];
   *   if (rejected.some((r) => r.reason === 'fetch first' || r.reason === 'non-fast-forward')) {
   *     await pull(repo);
   *   }
   * }
   * ```
   */
  public pushRejections(): GitPushRejection[] {
    // Parsed from the stderr Git wrote, then given the redaction of `context.stderr`. With
    // `porcelain: true` Git writes the status lines to stdout instead.
    const fromStderr = parsePushRejections(rawStderr(this));
    const rejections =
      fromStderr.length > 0
        ? fromStderr
        : parsePorcelainPushRejections(
            porcelainRun(this, 'push') ? (this.context.stdout ?? '') : '',
          );
    return rejections.map((rejection) => ({
      ...rejection,
      reason: redactText(rejection.reason),
      ...(rejection.source !== undefined ? { source: redactText(rejection.source) } : {}),
    }));
  }

  /**
   * Whether a failed `push` reports at least one rejected ref; see
   * {@link GitError.pushRejections}.
   */
  public isPushRejected(): boolean {
    return this.pushRejections().length > 0;
  }

  /**
   * The ref lines of a failed `fetch(repo, { porcelain: true })`, read from the error's output
   * without running Git: the lines Git printed for the refs it updated, and for the ones it
   * rejected (`status: 'rejected'`; Git prints no reason for them). Empty for any other error.
   * When Git rejects a ref in an `atomic` fetch, it updates none of the refs, although it printed
   * lines for the ones that would have been updated. A cancelled or killed call may stop after Git
   * updated its refs, so read the refs themselves to know.
   *
   * @example
   * ```typescript
   * try {
   *   await fetch(repo, { remote: 'origin', porcelain: true });
   * } catch (e) {
   *   const updates = e instanceof GitError ? e.fetchRefUpdates() : [];
   *   const rejected = updates.filter((u) => u.status === 'rejected').map((u) => u.ref);
   * }
   * ```
   */
  public fetchRefUpdates(): FetchRefUpdate[] {
    if (!porcelainRun(this, 'fetch')) {
      return [];
    }
    // A parallel fetch of several remotes sends each remote's ref lines to stderr
    return parseFetchPorcelain(this.context.stdout ?? '', this.context.stderr ?? '');
  }

  /**
   * The ref lines of a failed `push(repo, { porcelain: true })`, read from the error's output
   * without running Git: the refs Git updated and the rejected ones with their reason, for each
   * push URL. Empty for any other error.
   *
   * @example
   * ```typescript
   * try {
   *   await push(repo, { remote: 'origin', refspec: ['main', 'topic'], porcelain: true });
   * } catch (e) {
   *   const updates = e instanceof GitError ? e.pushRefUpdates() : [];
   *   const pushed = updates.filter((u) => u.status !== 'rejected').map((u) => u.ref);
   * }
   * ```
   */
  public pushRefUpdates(): PushRefUpdate[] {
    if (!porcelainRun(this, 'push')) {
      return [];
    }
    return parsePushPorcelain(this.context.stdout ?? '');
  }

  /**
   * Whether a failed `stashPush()` saved its entry before it failed, read from the error's output
   * without running Git. Git saves the entry first and then runs other commands to clean the work
   * tree (`clean`, `reset`, `checkout`, ...); when one of them fails, the call throws although
   * `stash@{0}` is the new entry. `false` for any other error, and when Git printed no
   * `Saved working directory and index state` line. With `quiet` Git prints none even when it
   * saved the entry, so there `false` does not show that nothing was saved: compare
   * `stashList()` before and after the push instead.
   *
   * @example
   * ```typescript
   * let saved: boolean | undefined;
   * try {
   *   ({ saved } = await stashPush(repo, { includeUntracked: true }));
   * } catch (e) {
   *   if (!(e instanceof GitError && e.stashSaved())) throw e;
   *   saved = true; // the entry exists; the work tree may be half cleaned
   * }
   * ```
   */
  public stashSaved(): boolean {
    const stashPush = STASH_PUSH.has(this) ? STASH_PUSH.get(this) : isStashPush(this.context.argv);
    if (!stashPush) {
      return false;
    }
    return (this.context.stdout ?? '').startsWith('Saved working directory and index state ');
  }
}

/** Whether `argv` (`git [<global options>] stash push ...`) ran `stash push`. */
function isStashPush(argv: readonly string[] | undefined): boolean {
  const index = argv ? commandIndex(argv, 1) : -1;
  return index !== -1 && argv?.[index] === 'stash' && argv[index + 1] === 'push';
}

/**
 * The command word of `argv` (`git [<global options>] <command> ...`, with any Git binary name)
 * when `--porcelain` follows it, else `undefined`. Only the command word counts, so a refspec
 * named `push` does not.
 */
function porcelainCommand(argv: readonly string[] | undefined): string | undefined {
  // argv[0] is the Git binary, whatever its name (even `config` or `submodule`)
  const index = argv ? commandIndex(argv, 1) : -1;
  return index !== -1 && argv?.includes('--porcelain', index + 1) ? argv[index] : undefined;
}

/**
 * Whether `error` ran `command` with `--porcelain`; an object that is not the error itself (a
 * `Proxy` around it) is read from its redacted argv.
 */
function porcelainRun(error: GitError, command: string): boolean {
  const known = PORCELAIN_COMMAND.has(error)
    ? PORCELAIN_COMMAND.get(error)
    : porcelainCommand(error.context.argv);
  return known === command;
}

/**
 * Error thrown when an argument is invalid (e.g., empty string where non-empty is required)
 *
 * This error is thrown at the API boundary before the requested Git command runs, providing
 * early feedback for invalid arguments. A few checks first ask Git itself (for example whether
 * it accepts a `clone` filter); the requested command still does not run.
 *
 * It extends {@link GitError} with kind `InvalidArgument`, so a `catch` that checks
 * `instanceof GitError` sees it too. Its context is empty.
 *
 * @example
 * ```typescript
 * try {
 *   await git.branchCreate(repo, nonEmpty('')); // throws GitArgumentError
 * } catch (e) {
 *   if (e instanceof GitArgumentError) {
 *     console.log('Invalid argument:', e.message);
 *   }
 * }
 * ```
 */
export class GitArgumentError extends GitError {
  /** `message` may quote the refused value: URL user information in it is replaced by `***`. */
  public constructor(message: string) {
    const redacted = redactMessageUrls(message);
    super('InvalidArgument', redacted);
    // Callers are responsible for redacting non-URL secrets they quote (a config value, for
    // example), so only URL user information is replaced here, and an already redacted value is
    // kept as the caller wrote it.
    this.message = redacted;
    this.name = 'GitArgumentError';
  }
}

// =============================================================================
// Runtime Capabilities (#14: Capabilities型定義)
// =============================================================================

/**
 * Runtime identifier
 */
export type Runtime = 'node' | 'deno' | 'bun';

/**
 * Runtime capabilities
 *
 * Used to determine what features are available in the current runtime.
 */
export type Capabilities = {
  /** Whether process spawning is available */
  canSpawnProcess: boolean;
  /** Whether environment variables can be read */
  canReadEnv: boolean;
  /** Whether temporary files can be written (for LFS progress) */
  canWriteTemp: boolean;
  /** Whether AbortSignal is supported */
  supportsAbortSignal: boolean;
  /** Whether kill signals can be sent to processes */
  supportsKillSignal: boolean;
  /** Runtime identifier */
  runtime: Runtime;
  /** Git version (if detected) */
  gitVersion?: string;
  /** Git LFS version (if detected) */
  lfsVersion?: string;
};

// =============================================================================
// LFS Configuration
// =============================================================================

/**
 * LFS mode configuration.
 *
 * - `'enabled'` (default): LFS behaves normally.
 * - `'disabled'`: the repository LFS functions that transfer or read LFS objects and files
 *   (`lfsPull()`, `lfsPush()`, `lfsFetch()`, `lfsPrune()`, `lfsCheckout()`, `lfsLsFiles()`,
 *   `lfsTrackList()`, `lfsMigrate*()`, `lfsPreUploadEx()`, `lfsPreDownloadEx()`) return without running
 *   Git LFS (with an empty result where they return one). `lfsLock()`, `lfsUnlock()` and
 *   `lfsLocks()` still run: locks live on the LFS server. Git's own commands are not changed:
 *   `checkout` and the like still run the smudge filter that the repository configures.
 * - object form: working-tree-populating operations (`checkout`, `switch`,
 *   `reset`, `merge`, `pull`, `rebase`, `restore`) run with
 *   `GIT_LFS_SKIP_SMUDGE=1` so Git leaves LFS pointer files in place instead of
 *   downloading their contents. The objects can be materialized later via the
 *   explicit `lfsPull()` / `lfsCheckout()` functions.
 */
export type LfsMode =
  | 'enabled'
  | 'disabled'
  | {
      /** Skip smudge filter (don't download LFS files on checkout). */
      skipSmudge?: boolean | undefined;
      /** Skip download, keeping pointer files (also implies skip-smudge). */
      skipDownload?: boolean | undefined;
    };

// =============================================================================
// Output Contract (#11: OutputContract方針確定)
// =============================================================================

/**
 * Output contract types for typed API
 *
 * Typed API only supports commands with predictable output formats.
 */
export type OutputContract =
  /** Raw output - no parsing */
  | { type: 'raw' }
  /** Porcelain format (v1 or v2) */
  | { type: 'porcelain'; version: 1 | 2 }
  /** JSON output */
  | { type: 'json' }
  /** Custom format with a specific delimiter */
  | { type: 'delimited'; delimiter: string; nullTerminated?: boolean }
  /** Custom pretty format for git log */
  | { type: 'pretty'; format: string };

/**
 * Command specification for typed API
 */
export type CommandSpec<TOptions, TResult> = {
  /** Command name (e.g., "status", "log") */
  name: string;
  /** Subcommands (e.g., ["lfs", "pull"]) */
  subcommands?: string[];
  /** Build argv from options */
  buildArgs: (options: TOptions) => string[];
  /** Output contract */
  outputContract: OutputContract;
  /** Parse stdout/stderr to result */
  parse: (stdout: string, stderr: string) => TResult;
};

// =============================================================================
// Execution Context (#10: 実行コンテキスト規約確定)
// =============================================================================

/**
 * Execution context for git commands
 *
 * Determines how git commands are executed:
 * - Worktree: `git -C <workdir> <command>`
 * - Bare: `git --git-dir=<gitDir> <command>`
 */
export type ExecutionContext =
  | { type: 'global' }
  | { type: 'worktree'; workdir: string }
  | { type: 'bare'; gitDir: string };

// =============================================================================
// Environment Isolation (§6.3: 宣言的環境隔離)
// =============================================================================

/**
 * An option that was removed: no value but `undefined` fits its type, and the type error names
 * the replacement.
 */
export type RemovedOpenOption<Message extends string> =
  | { readonly [K in Message]: never }
  | undefined;

/**
 * Options for opening a repository with environment isolation (§6.3)
 *
 * Provides declarative environment configuration for Git operations.
 */

export type GitOpenOptions = {
  /** Custom HOME directory (~/.gitconfig source) */
  home?: string | undefined;
  /**
   * Skip the system configuration file (`$(prefix)/etc/gitconfig`) when Git reads its
   * configuration: sets `GIT_CONFIG_NOSYSTEM=1` for the repository's commands. `false` only does
   * not set it; an inherited `GIT_CONFIG_NOSYSTEM` still applies. A value other than a boolean
   * throws `GitArgumentError`.
   */
  ignoreSystemConfig?: boolean | undefined;
  /**
   * Have Git read every path argument of the repository's commands literally: sets
   * `GIT_LITERAL_PATHSPECS=1` (and `GIT_GLOB_PATHSPECS`, `GIT_NOGLOB_PATHSPECS` and
   * `GIT_ICASE_PATHSPECS` to `0`, which Git refuses alongside it).
   *
   * Path arguments are pathspecs: without this, Git reads pathspec magic such as `:(exclude)x`,
   * `:!x` or `:/` and wildcards such as `*` in them, so a path from an untrusted source can select
   * other files than the one it names. With it, `add(repo, ['*.txt'])` names a file called
   * `*.txt`, and globs and magic stop working for this handle, also in the hooks and other
   * programs Git runs, which inherit the setting. `checkIgnore` and `stashPush` turn the setting
   * off for their own call and keep the paths literal another way, since `git check-ignore`
   * refuses it and `git stash push` uses pathspec magic itself (and resolves its paths from the
   * top level in a subdirectory); `stashPush` refuses `pathspecFromFile` on such a handle.
   * `lfsPull` and `lfsCheckout` turn it off because git-lfs uses pathspec magic; their patterns
   * are git-lfs patterns, which this option does not make literal. The same commands run through
   * `raw()` or `command()` get the setting unchanged. A value other than a
   * boolean throws `GitArgumentError`.
   */
  literalPathspecs?: boolean | undefined;
  /**
   * Credential helper, passed as `-c credential.helper=<helper>`; the same setting as
   * `credential.helper` (so it also replaces the context's credential configuration). Setting
   * both to different values throws `GitArgumentError`.
   */
  credentialHelper?: string | undefined;
  /** Additional environment variables */
  env?: Record<string, string> | undefined;
  /**
   * Controls how the parent process environment is inherited by spawned Git commands.
   *
   * By default, only a curated allowlist of variables that Git needs to operate is
   * inherited (environment variable traversal prevention). See {@link EnvInheritance} for
   * all supported forms:
   * - `true` — inherit the full parent environment.
   * - `string[]` — inherit the default allowlist plus the named variables.
   * - `{ add?, remove? }` — adjust the default allowlist (e.g. drop `SSH_AUTH_SOCK`).
   * - `(name) => boolean` — decide each variable individually.
   */
  inheritEnv?: EnvInheritance | undefined;
  /**
   * Let Git print its own messages in the language of `LANG` / `LC_*` for this repository.
   * Defaults to the context's `localizedMessages` (`false` unless set there). Translated
   * messages leave `GitError.category` `unknown`; see `localizedMessages` on the context.
   */
  localizedMessages?: boolean | undefined;
  /** Directories to prepend to PATH */
  pathPrefix?: string[] | undefined;
  /** Credential configuration (§6.4) */
  credential?: CredentialConfig | undefined;
  /** LFS mode configuration */
  lfs?: LfsMode | undefined;
  /**
   * Removed: open an untrusted repository with `openUntrustedRepo`, `openUntrustedBareRepo` or
   * `openUntrustedAnyRepo`, which make the checks this option made. Any value but `undefined`
   * throws `GitArgumentError`, so the checks are never skipped silently.
   *
   * @deprecated Use `openUntrustedRepo`, `openUntrustedBareRepo` or `openUntrustedAnyRepo`.
   */
  untrusted?: RemovedOpenOption<'untrusted was removed: use openUntrustedRepo, openUntrustedBareRepo or openUntrustedAnyRepo'>;
  /**
   * Removed: `openRepo`, `openBareRepo` and `openAnyRepo` run one Git process and never ask
   * again. `openBareRepo` opens a bare repository also under `safe.bareRepository=explicit`, and
   * `openAnyRepoEx` asks Git again for one it refused. Any value but `undefined` throws `GitArgumentError`.
   *
   * @deprecated Delete `probeBare: false`, which is now how the functions behave. Replace
   * `probeBare: true` with `openBareRepo`, or `openAnyRepoEx` for the retry.
   */
  probeBare?: RemovedOpenOption<'probeBare was removed: delete probeBare: false (now the default); for true, use openBareRepo or openAnyRepoEx'>;
  /**
   * Stop opening the repository: every Git process the open starts (the `rev-parse` probe, and
   * in the untrusted open functions the version, configuration and index checks) gets this signal, and
   * once it is aborted the open throws `GitError` with kind `Aborted`. The open's filesystem
   * reads are not interrupted; the signal is checked again after them. Opening changes nothing,
   * so there is nothing to clean up.
   *
   * It applies only while the repository is opened: the handle does not keep it, unlike `env`.
   * Pass `signal` to each later call (its `ExecOpts`) to stop that call.
   */
  signal?: AbortSignal | undefined;
};

// =============================================================================
// Credential Configuration (§6.4)
// =============================================================================

/**
 * What Git asks a credential provider for: the fields Git sends to a credential helper.
 */
export type CredentialRequest = {
  /** URL scheme, such as `https` or `http`. Git asks helpers only for HTTP(S), not for SSH. */
  protocol: string;
  /** Host name, with `:<port>` when the URL names one */
  host: string;
  /** Repository path; Git sends it only with `credential.useHttpPath` */
  path?: string;
  /** User name from the URL or from `credential.username`, when Git knows one */
  username?: string;
  /** The server's `WWW-Authenticate` headers (Git 2.41 and later) */
  wwwAuth?: string[];
  /**
   * OAuth refresh token that an earlier helper returned with a password that has expired, such
   * as one `cache` kept (Git 2.41 and later). A provider can use it to get a new access token.
   */
  oauthRefreshToken?: string;
  /**
   * What the asking program can accept in the answer (`capability[]`). `'authtype'` means the
   * provider may answer with a {@link SchemeCredential}: Git 2.46 and later offer it for their
   * own HTTP requests. Answer a request without it (older Git, and Git LFS versions that do not
   * offer it) with a {@link PasswordCredential}.
   */
  capabilities?: string[];
};

/**
 * A user name and password. Git sends them with HTTP Basic authentication (or another scheme the
 * server offers that works with a user name and password).
 */
export type PasswordCredential = {
  username: string;
  password: string;
  /**
   * When `password` stops being valid, such as an OAuth access token's expiry. Sent to Git as
   * `password_expiry_utc` (Unix seconds, rounded down, and at least 1 so that a date at or before
   * 1970 still counts as expired). Git 2.40 and later read it; older Git ignores it. Git does not
   * use a password that has already expired and asks the next helper; it keeps this answer's
   * `username` and `oauthRefreshToken`, and sends them to that helper. Git does not ask storage
   * helpers to store an expired password. `cache` keeps the expiry and stops returning the password
   * once it passes; `store` saves the password without its expiry, so it can return it later.
   */
  passwordExpiry?: Date;
  /**
   * OAuth refresh token, sent to Git as `oauth_refresh_token` (Git 2.41 and later read it, older
   * Git ignores it). Git passes it to the storage helpers it asks to store the credential, which
   * only happens when {@link CredentialConfig.configuredHelpers} is `'keep'` or a `helper` is set.
   */
  oauthRefreshToken?: string;
  authtype?: never;
  credential?: never;
};

/**
 * A pre-encoded credential for one HTTP authentication scheme, such as
 * `{ authtype: 'Bearer', credential: accessToken }`: Git sends `Authorization: <authtype>
 * <credential>`. Return it only when {@link CredentialRequest.capabilities} includes
 * `'authtype'` (Git 2.46 and later, for Git's own HTTP requests); otherwise the command fails
 * with `GitArgumentError`. `passwordExpiry` and `oauthRefreshToken` work as for a
 * {@link PasswordCredential}: an expired `credential` is skipped the same way.
 */
export type SchemeCredential = {
  /** Authentication scheme, such as `Bearer`: an HTTP token (letters, digits and `!#$%&'*+-.^_`|~`) */
  authtype: string;
  /** The value sent after the scheme, without line breaks */
  credential: string;
  /**
   * Whether the credential is only good for a short time. Git still asks storage helpers to
   * `store` it, with `ephemeral=1`, so that they can skip it.
   */
  ephemeral?: boolean;
  /** When `credential` stops being valid (see {@link PasswordCredential.passwordExpiry}) */
  passwordExpiry?: Date;
  /** OAuth refresh token (see {@link PasswordCredential.oauthRefreshToken}) */
  oauthRefreshToken?: string;
  username?: never;
  password?: never;
};

/** What a {@link CredentialConfig.provider} returns */
export type Credential = PasswordCredential | SchemeCredential;

/** Context passed to a {@link CredentialConfig.provider} call */
export type CredentialProviderContext = {
  /** Aborted when the Git command that asked is aborted or ends */
  signal: AbortSignal;
};

/**
 * Credential configuration for Git authentication (§6.4)
 *
 * Accepted in a context (every command, including `clone` and `lsRemote`) and by `openRepo`,
 * `openBareRepo` and `openAnyRepo` (that repository; it replaces the context's configuration as
 * a whole, so a secret meant for one remote is not sent to another repository's remotes).
 *
 * Git asks credential helpers for user names and passwords over HTTP(S), one after another, until
 * one answers with both. type-git puts its helpers in this order:
 *
 * 1. `provider`, then the static `password` / `token`: type-git answers these itself through a
 *    helper it passes to Git. Git LFS asks Git for credentials, so its transfers use them too.
 * 2. `helper`, a Git credential helper.
 * 3. The same for `fallback`.
 *
 * When `provider`, `password` or `token` is set anywhere, the helpers from your Git configuration
 * are not asked (see {@link CredentialConfig.configuredHelpers}). Git does not use credential
 * helpers for SSH; use SSH keys, `ssh-agent` or `GIT_SSH_COMMAND` in `env` for SSH remotes.
 * Running a `provider` needs an adapter that implements {@link CredentialBridgeAdapter} (the
 * Node.js, Bun and Deno adapters do).
 */
export type CredentialConfig = {
  /** Git credential helper, such as `store`, `cache`, `manager` or `!<shell command>` */
  helper?: 'store' | 'cache' | 'manager-core' | string | undefined;

  /** Path to a custom helper binary; its directory is prepended to `PATH` */
  helperPath?: string | undefined;

  /**
   * Answer Git's credential requests from JavaScript. Return `undefined` to let Git ask the next
   * helper. A rejection is reported when the command fails: the call rejects with that error.
   */
  provider?:
    | ((
        request: CredentialRequest,
        context: CredentialProviderContext,
      ) => Promise<Credential | undefined> | Credential | undefined)
    | undefined;

  /**
   * User name. Passed as `-c credential.username=<name>` (the default user name Git sends), and
   * used with `password` or `token`.
   */
  username?: string | undefined;
  /** Static password, sent with `username` (or the user name in the URL) */
  password?: string | undefined;
  /**
   * Static access token, sent as the password. The user name is `username`, else the one in
   * the URL, else `token` (accepted by servers that ignore it for token authentication).
   */
  token?: string | undefined;

  /**
   * Limit this configuration (its `provider`, static credentials, `helper` and `username`) to
   * remotes that match this URL, the way Git matches `credential.<url>.*` keys: for example
   * `https://example.com` or `https://example.com/org/`. Without it, the configuration answers
   * for every HTTP(S) host Git asks about, including hosts that a repository names itself (an
   * LFS endpoint in a committed `.lfsconfig`, a submodule URL, a redirect). Set it whenever
   * `password` or `token` is meant for one server. Must not contain `=`.
   */
  url?: string | undefined;

  /** Asked after this configuration's provider, static credentials and helper */
  fallback?: CredentialConfig | undefined;

  /**
   * Called when Git rejects a credential that `provider`, `password` or `token` gave (Git asks
   * the helper to `erase` it, for example after HTTP 401).
   */
  onAuthFailure?: ((error: Error, request: CredentialRequest) => void) | undefined;

  /**
   * Whether the credential helpers from Git's configuration files are asked first (`'keep'`) or
   * not at all (`'replace'`, passed as `-c credential.helper=` before type-git's helpers).
   * Defaults to `'replace'` when `provider`, `password` or `token` is set anywhere in this
   * configuration, else `'keep'`.
   */
  configuredHelpers?: 'keep' | 'replace' | undefined;
};

// =============================================================================
// Audit Mode (Command Auditing & Tracing)
// =============================================================================

/**
 * Audit event fired when a Git command starts execution
 */
export type AuditEventStart = {
  /** Event type discriminator */
  type: 'start';
  /** Timestamp in milliseconds since epoch */
  timestamp: number;
  /**
   * Command arguments (e.g., ['git', '-C', '/path', 'status']), with URL user information and
   * `http.extraHeader` values replaced by `***`
   */
  argv: string[];
  /** Execution context (global, worktree, or bare) */
  context: ExecutionContext;
};

/**
 * Audit event fired when a Git command completes
 */
export type AuditEventEnd = {
  /** Event type discriminator */
  type: 'end';
  /** Timestamp in milliseconds since epoch */
  timestamp: number;
  /** Command arguments (same as start event, credentials replaced by `***`) */
  argv: string[];
  /** Execution context (same as start event) */
  context: ExecutionContext;
  /** Text output; empty when binary stdout is selected. */
  stdout: string;
  /** Original stdout bytes when binary output is selected. */
  stdoutBytes?: Uint8Array;
  /** Standard error from the command, with URL credentials and header values replaced by `***` */
  stderr: string;
  /** Exit code (0 = success) */
  exitCode: number;
  /** Native termination signal, when reported by the execution adapter. */
  signal?: string;
  /** Whether command was aborted via AbortSignal */
  aborted: boolean;
  /** Duration in milliseconds */
  duration: number;
  /**
   * Set when cleaning up after the command failed, such as removing the temporary directory of
   * type-git's credential endpoint. It does not change the command's result or error.
   */
  cleanupError?: unknown;
};

/**
 * Audit event for Git command execution lifecycle
 *
 * Discriminated union based on event type.
 *
 * @example
 * ```typescript
 * const ctx = createContext({
 *   audit: {
 *     onAudit: (event) => {
 *       if (event.type === 'start') {
 *         console.log(`→ ${event.argv.join(' ')}`);
 *       } else {
 *         console.log(`✓ completed in ${event.duration}ms (exit ${event.exitCode})`);
 *       }
 *     }
 *   }
 * });
 * ```
 */
export type AuditEvent = AuditEventStart | AuditEventEnd;

/**
 * Trace output from GIT_TRACE environment variable
 *
 * Captures Git's internal debug output when GIT_TRACE is enabled.
 * Automatically enabled when onTrace callback is provided.
 *
 * @example
 * ```typescript
 * const ctx = createContext({
 *   audit: {
 *     onTrace: (trace) => {
 *       console.log(`[GIT_TRACE] ${trace.line}`);
 *     }
 *   }
 * });
 * ```
 */
export type TraceEvent = {
  /** Timestamp in milliseconds since epoch */
  timestamp: number;
  /** Raw trace output line from git stderr */
  line: string;
};

/**
 * Audit configuration for Git instance
 *
 * Provides hooks for observing Git command execution lifecycle
 * and internal Git trace output.
 *
 * @example
 * ```typescript
 * const ctx = createContext({
 *   audit: {
 *     onAudit: (event) => {
 *       if (event.type === 'start') {
 *         console.log(`[AUDIT] Starting: ${event.argv.join(' ')}`);
 *       } else {
 *         console.log(`[AUDIT] Completed: exit ${event.exitCode}, ${event.duration}ms`);
 *       }
 *     },
 *     onTrace: (trace) => {
 *       console.log(`[TRACE] ${trace.line}`);
 *     }
 *   }
 * });
 * ```
 */
export type AuditConfig = {
  /**
   * Callback invoked for each Git command lifecycle event
   *
   * Receives 'start' event before command execution and 'end' event after.
   */
  onAudit?: ((event: AuditEvent) => void) | undefined;

  /**
   * Callback invoked for GIT_TRACE output
   *
   * When provided, GIT_TRACE=1 is automatically set.
   * Trace output is parsed from stderr lines.
   */
  onTrace?: ((trace: TraceEvent) => void) | undefined;
};

/** Standalone upstream programs that `command()` from `type-git/strict` can launch next to Git. */
export type CompanionExecutable = 'scalar' | 'gitk' | 'gitweb';
