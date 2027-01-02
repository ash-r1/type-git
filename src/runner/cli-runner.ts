import { validateOptions as checkOptions } from '../core/option-rules.js';
/**
 * CLI Runner - Core execution engine for Git commands
 *
 * This module provides:
 * - CliRunner: Executes Git commands with progress tracking and abort support
 * - Progress collection from stderr (Git and LFS)
 * - Error mapping from Git exit codes
 */

import process from 'node:process';
import type {
  CredentialBridgeAdapter,
  CredentialBridgeSession,
  ExecAdapter,
  FsAdapter,
  RuntimeAdapters,
  SpawnOptions,
  SpawnResult,
  StreamHandler,
} from '../core/adapters.js';
import { type EnvInheritance, resolveInheritedEnv } from '../core/env.js';
import {
  limitedList,
  localChangesMessage,
  rebaseUnresolved,
  unresolvedConflictReason,
} from '../core/error-states.js';
import { hasProxyAuthenticationRequired } from '../core/http-failure.js';
import { lfsLockFailure, lfsSubcommand } from '../core/lfs-lock-failure.js';
import {
  listsSecretConfig,
  messageLines,
  REDACTED,
  redactArgv,
  redactMessageUrls,
  redactStdout,
  redactText,
} from '../core/redact.js';
import type {
  AuditConfig,
  CompanionExecutable,
  ExecOpts,
  ExecutionContext,
  GitErrorKind,
  GitOutputMode,
  GitProgress,
  LfsProgress,
  RawResult,
} from '../core/types.js';
import { type CredentialConfig, GitArgumentError, GitError } from '../core/types.js';
import { CREDENTIAL_ADDRESS_ENV, CREDENTIAL_TOKEN_ENV } from '../internal/credential-env.js';
import {
  type CredentialPlan,
  type CredentialResponderState,
  createCredentialResponder,
  planCredential,
} from '../internal/credential-plan.js';
import { checkedEnvInheritance, checkedNames } from '../internal/env-shape.js';
import { decodeEscaped, plainText } from '../internal/path-bytes.js';
import {
  detectErrorCategory,
  LFS_UNLOCK_REQUEST_NETWORK,
  PROXY_AUTHENTICATION_LINE,
  parseGitProgress,
  parseLfsStderrProgress,
} from '../parsers/index.js';
import { withMessageDetails } from './message-details.js';
import { sshFailureMessage } from './ssh-failure.js';

/**
 * Regex patterns for error message extraction
 */
const FATAL_ERROR_PATTERN = /fatal:\s*(.+)/i;
/**
 * An `error:` line, also after another prefix (`remote: error: ...`), but not git-lfs's own
 * `Fatal error: <reason>` or `Authorization error: <url>`, whose words before `error:` belong to
 * the reason.
 */
const ERROR_PATTERN = /(?<![A-Za-z] )error:\s*(.+)/i;
/** The closing line of a refused `git cherry-pick` or `git revert` (sequencer.c). */
const SEQUENCER_SUMMARY = /^(?:cherry-pick|revert) failed$/;
/**
 * A `fatal:` line that only closes a refusal whose reason an earlier `error:` line gives:
 * `git branch -m`/`-c` of older Git such as 2.25 (`error: refname ... not found`), a transport that
 * stopped after a refused atomic push or a failed HTTP request (`error: RPC failed; ...`).
 */
const FATAL_SUMMARY = /^(?:Branch (?:rename|copy) failed|the remote end hung up unexpectedly)$/;
/** The `error:` lines of Git's own stderr, which come before that closing line. */
const SEQUENCER_REASON = /^error:\s*(.+)$/gm;
/**
 * A line of the ref report `git fetch` prints on stderr that says nothing went wrong: `From
 * <url>`, `Fetching <remote>`, and ` <flag> <summary> <from> -> <to>` for an updated ref (`*`,
 * `+`, `-`, `=`, `t` or a space for a fast-forward). A rejected ref (` ! [rejected] ...`) is a
 * reason, so it is not one of them. The notes a fetch can print after them are skipped too: a
 * pruned branch left `refs/remotes/<remote>/HEAD` dangling, and `git gc --auto` starting.
 */
const FETCH_REPORT_LINE =
  /^(?:From \S|Fetching \S| [ *+\-=t] .* -> |\s+\(?refs\/\S+ has become dangling|Auto packing the repository|See "git help gc")/;

/**
 * Regex pattern for splitting lines by carriage return or newline
 */
/**
 * The closing line of a refused `git push` (transport.c), and the line an atomic push prints first
 * (send-pack.c). The reason is in the ref status lines (` ! [rejected] <src> -> <dst> (<why>)`)
 * that Git prints between `To <url>` and that line.
 */
const PUSH_SUMMARY = /^(?:failed to push some refs to |atomic push failed for ref )/;
/** A ref status line of a refused push (transport.c print_ref_status), and the remote's lines. */
const PUSH_REJECTED_LINE = /^ ! \S/;
/** Progress a remote prints while it receives a pack, which says nothing about a refusal. */
const REMOTE_PROGRESS =
  /^remote: (?:Resolving deltas|Counting objects|Compressing objects|Total |Enumerating objects|Writing objects|$)/;
/**
 * A line that does not continue the message before it: a line Git prefixes, an empty line, or the
 * `To <url>` of a push.
 */
const MESSAGE_CONTINUATION_END =
  /^(?:(?:error|fatal|warning|hint|remote): |To \S|\s*$|Everything up-to-date$|[A-Z][a-z]+(?: [a-z]+)*: +\d+% )/;
/**
 * The closing line of the status `git commit` prints on stdout when there is nothing to commit
 * (wt-status.c). Only these are taken from stdout: other output there (a diff, file contents) is
 * not a message.
 */
const NOTHING_TO_COMMIT =
  /^(?:nothing to commit\b|nothing added to commit\b|no changes added to commit\b)/;
/**
 * The closing line git-lfs prints after a transfer failed (`error: failed to fetch some objects
 * from '<url>'` from `lfs fetch`, `Failed to fetch some objects from '<url>'` from `lfs pull`,
 * `failed to push some objects to '<url>'`). The reasons, one per object or one for the batch,
 * are the lines it printed before it.
 */
const LFS_TRANSFER_SUMMARY =
  /^(?:error: )?failed to (?:fetch some objects from|push some objects to) '/i;
/**
 * git-lfs lines that say nothing about why it failed: the ref it scans, where it logged a panic,
 * and the warnings (with the command they suggest) that the server has no locking API or that it
 * has one which is not turned on.
 */
const LFS_NOT_A_REASON =
  /^(?:Fetching reference |Errors logged to |Use `git lfs logs last`|Remote ".*" does not support the Git LFS locking API\. |Locking support detected on remote ".*"\. |\s+\$ git config )/;

/** A credential header line (`Authorization: Basic ...`), up to its value. */
const SECRET_HEADER_LINE = /^(\s*(?:(?:proxy-)?authorization|cookie):\s*).+$/i;
const REDACTED_VALUE = '***';

/** A message line that Git ends with a list (`:`) or wraps (no closing punctuation). */
const MESSAGE_CONTINUES = /(?::|[^.!?)'"`\]])$/;

const LINE_SEPARATOR_PATTERN = /\r|\n/;

/** A rooted Windows path (`\\x`, `/x`, `C:\\x`, `C:/x`, UNC), not drive-relative `C:x`. */
const WINDOWS_ROOTED_PATH_PATTERN = /^(?:[\\/]|[A-Za-z]:[\\/])/;

/**
 * Whether `path` is rooted on `platform`, so that resolving it against any working directory
 * gives the same place. On POSIX only `/` roots a path; `\\x` and `C:/x` are relative names.
 */
export function isRootedPath(path: string, platform: string = process.platform): boolean {
  return platform === 'win32' ? WINDOWS_ROOTED_PATH_PATTERN.test(path) : path.startsWith('/');
}

/**
 * Working directory for one spawn. Git gets its repository through `-C` / `--git-dir`, which it
 * resolves against this directory, so a relative repository path keeps the caller's directory
 * (setting both would point Git at `<path>/<path>`). Companion programs get no such argument and
 * always run in the repository directory.
 */
function spawnCwd(context: ExecutionContext, companion: boolean): string | undefined {
  const directory =
    context.type === 'worktree'
      ? context.workdir
      : context.type === 'bare'
        ? context.gitDir
        : undefined;
  if (directory === undefined) {
    return undefined;
  }
  return companion || isRootedPath(directory) ? directory : undefined;
}

const WINDOWS_SEPARATOR_PATTERN = /[\\/]/;
const WINDOWS_DRIVE_PATTERN = /^[A-Za-z]:/;

/**
 * Anchor a relative directory or program path to the host process's current directory, so it
 * names the same place when the spawn gets a repository `cwd`. An empty path (an empty `PATH`
 * entry) becomes that directory itself. Rooted and Windows drive-relative (`C:x`, which depends
 * on that drive's own directory) paths are left unchanged.
 */
function anchorToCaller(path: string): string {
  const windows = process.platform === 'win32';
  if (path === '') {
    // An empty PATH entry means the working directory, which would become the repository.
    return process.cwd();
  }
  if (isRootedPath(path) || (windows && WINDOWS_DRIVE_PATTERN.test(path))) {
    return path;
  }
  return `${process.cwd()}${windows ? '\\' : '/'}${path}`;
}

const WINDOWS_QUOTED_PATTERN = /^".*"$/;

/** The key that holds the search path: Windows names are case-insensitive (often `Path`). */
function pathKeyOf(env: Record<string, string>): string {
  return process.platform === 'win32'
    ? (Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'PATH')
    : 'PATH';
}

/**
 * Anchor every relative or empty `PATH` entry (in every case variant of the key on Windows) to
 * the caller's directory. Once the spawn gets a repository `cwd`, the program search would
 * otherwise look for `git` inside the repository.
 * Rooted entries (quoted ones too on Windows) are left unchanged.
 */
function anchorSearchPath(env: Record<string, string>): void {
  const windows = process.platform === 'win32';
  const delimiter = windows ? ';' : ':';
  // Windows can hold case variants (`Path` and `PATH`); the child may read any of them.
  const keys = windows ? Object.keys(env).filter((key) => key.toLowerCase() === 'path') : ['PATH'];
  for (const key of keys) {
    const value = env[key];
    if (value === undefined) {
      continue;
    }
    env[key] = value
      .split(delimiter)
      .map((entry) =>
        windows && WINDOWS_QUOTED_PATTERN.test(entry) ? entry : anchorToCaller(entry),
      )
      .join(delimiter);
  }
}

/**
 * A program path such as `./tools/git` would otherwise be resolved against the repository
 * directory once the spawn gets `cwd`, so anchor it to the caller's directory. A bare program
 * name (`git`) is still looked up on `PATH`.
 */
function callerRelativeProgram(program: string, cwd: string | undefined): string {
  const windows = process.platform === 'win32';
  const hasSeparator = windows ? WINDOWS_SEPARATOR_PATTERN.test(program) : program.includes('/');
  return cwd === undefined || !hasSeparator ? program : anchorToCaller(program);
}

/**
 * Regex pattern for GIT_TRACE output lines
 * Format: "HH:MM:SS.microseconds trace: ..." or "HH:MM:SS.microseconds git.c:..."
 * Must match the trace: prefix or a source file pattern (e.g., git.c:, run-command.c:)
 */
const GIT_TRACE_PATTERN = /^\d{2}:\d{2}:\d{2}\.\d+\s+(?:trace:|[A-Za-z0-9_.-]+\.c:)/;

/** The runtimes' wording of a spawn that found no program or no working directory. */
const SPAWN_NOT_FOUND =
  /ENOENT|ENOTDIR|No such cwd|cwd is not a directory|entity not found|NotFound|Not a directory/;
/**
 * A conflict reported on stdout: `CONFLICT (content): ...` from ort/recursive, rebase, cherry-pick
 * and revert, or `Automatic merge failed; fix conflicts ...` from `git merge`, which the `resolve`
 * and `octopus` strategies print without a `CONFLICT` line.
 */
const STDOUT_CONFLICT = /^(?:CONFLICT \(|Automatic merge failed; fix conflicts)/m;
/** Variables that make Git (or curl) write diagnostics into stderr alongside its own messages. */
const TRACE_ENV_PATTERN = /^(?:GIT_TRACE\w*|GIT_CURL_VERBOSE)$/i;

/** Remove tracing variables (GIT_TRACE, GIT_TRACE2*, GIT_TRACE_*, GIT_CURL_VERBOSE) in place. */
function stripTraceEnv(env: Record<string, string>): void {
  for (const key of Object.keys(env)) {
    if (TRACE_ENV_PATTERN.test(key)) {
      delete env[key];
    }
  }
}

/**
 * Convert parsed LFS stderr progress to LfsProgress type
 */
function toLfsProgress(info: ReturnType<typeof parseLfsStderrProgress>): LfsProgress | null {
  if (!info) {
    return null;
  }
  return {
    direction: info.direction,
    bytesSoFar: info.bytesSoFar,
    bytesTotal: info.bytesTotal,
    bitrate: info.bitrate ?? undefined,
    filesCompleted: info.filesCompleted,
    filesTotal: info.filesTotal,
    percent: info.percent,
  };
}

/**
 * Convert parsed Git progress to GitProgress type
 */
function toGitProgress(
  info: ReturnType<typeof parseGitProgress>,
  message: string,
): GitProgress | null {
  if (!info) {
    return null;
  }
  return {
    phase: info.phase,
    current: info.current,
    total: info.total,
    percent: info.percent,
    message,
  };
}

/**
 * Process a single line for progress callbacks
 */
function processProgressLine(
  line: string,
  onProgress: ((progress: GitProgress) => void) | undefined,
  onLfsProgress: ((progress: LfsProgress) => void) | undefined,
): void {
  const trimmed = line.trim();
  if (!trimmed) {
    return;
  }

  // Try to parse as LFS progress first (more specific patterns)
  if (onLfsProgress) {
    const lfsProgress = toLfsProgress(parseLfsStderrProgress(trimmed));
    if (lfsProgress) {
      onLfsProgress(lfsProgress);
      return;
    }
  }

  // Try to parse as Git progress
  if (onProgress) {
    const gitProgress = toGitProgress(parseGitProgress(trimmed), trimmed);
    if (gitProgress) {
      onProgress(gitProgress);
    }
  }
}

/**
 * Whether `args` run `git credential fill`, whose output holds a user name and password.
 * Global options before the subcommand are skipped (`-c k=v`, `-C dir` and the like).
 */
/**
 * A word of a `git config` call that names a key whose value can hold a secret: an
 * `extraHeader`, an SMTP or IMAP password, a credential helper, `imap.tunnel`, `core.sshCommand`,
 * `core.gitProxy` or a proxy (`http[.<url>].proxy`, `remote.<name>.proxy`).
 */
const SECRET_CONFIG_WORD =
  /extraheader|smtppass|credential\.|imap\.(?:pass|tunnel)|sshcommand|gitproxy|\.proxy\b/i;

/**
 * Whether `args` run `git config` with a word that names a key whose value can hold a secret
 * (SECRET_CONFIG_WORD: a key, a name pattern), or `git config get` by a pattern or URL without
 * `--show-names` (`--regexp`, `--url`): its standard output is then a value, with no key beside it
 * to show whether it is a secret one.
 */
export function readsExtraHeader(args: readonly string[]): boolean {
  const command = commandWordIndex(args);
  if (command === -1 || args[command] !== 'config') {
    return false;
  }
  const words = args.slice(command + 1);
  return (
    words.some((word) => SECRET_CONFIG_WORD.test(word)) ||
    (words.some((word) => word === '--regexp' || word === '--url' || word.startsWith('--url=')) &&
      !lastFlag(words, ['--show-names'], ['--no-show-names']))
  );
}

/**
 * Whether `args` runs `git config` without `-z`, or `git var -l` (which lists the config too and
 * has no `-z`), whose output gives a value's line feeds as they are: a secret value in it cannot be
 * told apart from the entries after it.
 */
function listsConfigByLine(args: readonly string[]): boolean {
  const command = commandWordIndex(args);
  if (command === -1) {
    return false;
  }
  const words = args.slice(command + 1);
  return args[command] === 'var'
    ? words.includes('-l')
    : args[command] === 'config' && !lastFlag(words, ['-z', '--null'], ['--no-null']);
}

/**
 * Whether the last of `on` and `off` in `words` is one of `on` (Git takes the last of an option
 * and its negation): false when neither is given.
 */
function lastFlag(
  words: readonly string[],
  on: readonly string[],
  off: readonly string[],
): boolean {
  let set = false;
  for (const word of words) {
    if (on.includes(word)) {
      set = true;
    } else if (off.includes(word)) {
      set = false;
    }
  }
  return set;
}

/** The index of the first word of `args` that is not a Git global option (or its value). */
function commandWordIndex(args: readonly string[]): number {
  for (let index = 0; index < args.length; index++) {
    const word = args[index] as string;
    if (GLOBAL_OPTIONS_WITH_VALUE.has(word)) {
      index++;
      continue;
    }
    if (!word.startsWith('-')) {
      return index;
    }
  }
  return -1;
}

/** Git's global options that take their value as the next word (git.c handle_options). */
const GLOBAL_OPTIONS_WITH_VALUE = new Set([
  '-c',
  '-C',
  '--config-env',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--super-prefix',
  '--shallow-file',
  '--attr-source',
]);

export function printsCredential(args: readonly string[]): boolean {
  const command = commandWordIndex(args);
  const rest = args.slice(command + 1);
  switch (command === -1 ? undefined : args[command]) {
    case 'credential':
      return rest.includes('fill');
    // A helper Git ships, run directly: `get` prints the stored credential.
    case 'credential-store':
    case 'credential-cache':
      return rest.includes('get');
    default:
      return false;
  }
}

/**
 * Credential configuration
 *
 * @deprecated Use {@link CredentialConfig}; this alias is kept for compatibility.
 */
export type CredentialHelperConfig = CredentialConfig;

/**
 * A `GIT_TEXTDOMAINDIR` that cannot be a directory: a path below the runtime's executable,
 * which is a file. Git sets up message translation only when this variable names a
 * directory (`git_setup_gettext` in gettext.c), and its shell scripts read it the same way,
 * so Git prints its messages untranslated.
 */
export function untranslatedTextDomainDir(): string {
  return `${process.execPath || '/dev/null'}/type-git-untranslated`;
}

/** Set `name`, replacing every key that names the same variable (any case on Windows). */
function setEnvValue(env: Record<string, string>, name: string, value: string): void {
  if (process.platform === 'win32') {
    for (const key of Object.keys(env)) {
      if (key.toUpperCase() === name) {
        delete env[key];
      }
    }
  }
  env[name] = value;
}

/**
 * Options for CliRunner
 */
export type CliRunnerOptions = {
  /** Paths for upstream standalone programs; gitweb defaults to gitweb.cgi on PATH. */
  companionBinaries?: { [K in CompanionExecutable]?: string | undefined } | undefined;
  /** Git binary path (default: 'git') */
  gitBinary?: string | undefined;
  /** Additional environment variables */
  env?: Record<string, string> | undefined;
  /**
   * Controls how the parent process environment is inherited by spawned Git commands.
   *
   * By default, only a curated allowlist of variables that Git needs to operate is
   * inherited (environment variable traversal prevention); the full parent environment is
   * NOT forwarded. See {@link EnvInheritance} for all options.
   *
   * @default undefined (inherit the default allowlist)
   */
  inheritEnv?: EnvInheritance | undefined;
  /**
   * Let Git print its own messages in the language of `LANG` / `LC_*`.
   *
   * By default type-git sets `GIT_TEXTDOMAINDIR` to a path that cannot be a directory, so Git
   * leaves its messages untranslated whatever the locale is. The error category
   * (`GitError.category`, `isRetryable()`, `needsAuthentication()`) is read from Git's English
   * messages, so a translated message would leave it `unknown`; `isLockConflict()`,
   * `isUnresolvedConflict()`, `wouldOverwriteLocalChanges()`, `isNotRepository()`,
   * `isRevisionNotFound()`, `isCertificateProblem()`, `isRemoteRepositoryNotFound()` and
   * `needsProxyAuthentication()` read them
   * too. `pushRejections()` is not affected: Git does not translate the ` ! [rejected]` lines.
   * Functions whose result is parsed from Git's messages
   * (`branchList`, `clean`, `commitDryRun`, `grep`, `nameRev`, ...) and type-git's own probes keep them
   * untranslated in either case, so their errors are reported in English. Git skips the rest of its
   * translation setup too: it does not apply `LC_TIME` (`%a`, `%b` and `%c` in date formats
   * stay English), and Git before 2.39 does not apply `LC_CTYPE` either (case-insensitive
   * matching of non-ASCII text in `grep -i` and `log -i --grep` follows the C locale). The
   * output of ssh, curl and Git LFS is not affected. Set `true` to keep Git's translations
   * (and any `GIT_TEXTDOMAINDIR` you pass in `env`). A `GIT_TEXTDOMAINDIR` passed in the `env`
   * of a single `raw()` or `command()` call is used as given; one in the `env` of another
   * function's call is replaced like the context's.
   *
   * @default false
   */
  localizedMessages?: boolean | undefined;
  /** Directories to prepend to PATH */
  pathPrefix?: string[] | undefined;
  /** Custom HOME directory for git config isolation */
  home?: string | undefined;
  /** Credential configuration; see {@link CredentialConfig} */
  credential?: CredentialConfig | undefined;
  /** Audit configuration for command tracking and tracing */
  audit?: AuditConfig | undefined;
  /**
   * `key=value` configuration passed with `-c` to every command (and to companion programs
   * through `GIT_CONFIG_PARAMETERS`). Merged runners append to the parent's list.
   */
  configOverrides?: readonly string[] | undefined;
};

/**
 * Per-call options for {@link CliRunner.run} / {@link CliRunner.runOrThrow}.
 *
 * Extends {@link ExecOpts} with standard input. Here `env` is applied over everything the runner
 * resolved, so command functions use it for the variables they set themselves (such as
 * `GIT_LFS_SKIP_SMUDGE` for an LFS skip-smudge mode) and `raw()` for its caller's `env`. A
 * command function's own `ExecOpts.env` goes to {@link CliRunner.forCall} instead, never here.
 */
export type RunOptions = ExecOpts & {
  /** Data written to standard input (UTF-8 for a string, bytes unchanged), then closed. */
  stdin?: string | Uint8Array | undefined;
  /** Throw `StdinWriteFailed` when the adapter reports `stdinError` (see `CommandExecOpts`). */
  failOnStdinError?: boolean | undefined;
  /**
   * Extra environment variables merged on top of the resolved environment for
   * this single command. Values here take precedence over the configured
   * environment but do not persist across calls.
   */
  env?: Record<string, string> | undefined;
};

/** Run options accepted by grammar-checked command execution. */
export type CommandRunOptions = RunOptions & { stdout?: GitOutputMode | undefined };

/** Reject per-call environment entries that a process environment cannot represent. */
function validateEnv(env: unknown): void {
  if (env === undefined) {
    return;
  }
  if (env === null || typeof env !== 'object' || Array.isArray(env)) {
    throw new GitArgumentError('env must be an object of string values');
  }
  for (const [name, value] of Object.entries(env)) {
    // `__proto__` cannot be copied onto the resolved environment as an own variable.
    if (name === '' || name === '__proto__' || name.includes('=') || name.includes('\0')) {
      throw new GitArgumentError(
        `env name must be non-empty, not __proto__, and contain neither '=' nor NUL: ${JSON.stringify(name)}`,
      );
    }
    if (typeof value !== 'string' || value.includes('\0')) {
      throw new GitArgumentError(`env value for ${name} must be a string without NUL`);
    }
  }
}

/**
 * Apply per-call variables on top of the resolved environment. Windows treats names
 * case-insensitively and passes only one of several same-named keys to the child, so an
 * existing key that differs only in case is removed before the per-call value is set.
 */
function applyEnvOverride(env: Record<string, string>, override: Record<string, string>): void {
  const isWindows = process.platform === 'win32';
  for (const [name, value] of Object.entries(override)) {
    if (isWindows) {
      const lower = name.toLowerCase();
      for (const key of Object.keys(env)) {
        if (key !== name && key.toLowerCase() === lower) {
          delete env[key];
        }
      }
    }
    // defineProperty keeps a `__proto__` name an own variable instead of a prototype change.
    Object.defineProperty(env, name, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
}

/**
 * Refuse an argv word that is not a string or holds NUL.
 *
 * A spawn converts any other value to a string, so an array or an object with its own toString
 * would reach Git as text that no check before this one saw. A process argument is a C string, so
 * a word with NUL cannot reach Git intact: Node, Bun and Deno refuse to spawn it, and an adapter
 * that passed it on would cut the word at the NUL. Refusing both here reports a caller error
 * instead of running Git on different words.
 */
function validateArgv(argv: readonly unknown[]): void {
  for (const [index, word] of argv.entries()) {
    if (typeof word !== 'string') {
      // Kept local: the runner does not import the operand checks and their constraint tables.
      const got = word === null ? 'null' : Array.isArray(word) ? 'array' : typeof word;
      throw new GitArgumentError(`an argument must be a string (got ${got})`);
    }
    if (word.includes('\0')) {
      throw new GitArgumentError(
        `an argument must not contain a NUL character (got ${JSON.stringify(redactedWord(argv, index))})`,
      );
    }
  }
}

/**
 * The word at `index` of the redacted argv: a word after a bare extraHeader key is a header value,
 * which the word alone does not show. Words that are not strings count as empty.
 */
function redactedWord(argv: readonly unknown[], index: number): string {
  return redactArgv(argv.map((word) => (typeof word === 'string' ? word : '')))[index] as string;
}

/** Validate per-call stdin and env before any process starts. */
export function validateIO(opts: CommandRunOptions | undefined): void {
  validateEnv(opts?.env);
  if (opts?.stdout !== undefined && opts.stdout !== 'text' && opts.stdout !== 'bytes') {
    throw new GitArgumentError('stdout must be text or bytes');
  }
  const input = opts?.stdin;
  if (
    input !== undefined &&
    typeof input !== 'string' &&
    !(ArrayBuffer.isView(input) && Object.prototype.toString.call(input) === '[object Uint8Array]')
  ) {
    throw new GitArgumentError('stdin must be a string or Uint8Array');
  }
  const failOnStdinError: unknown = opts?.failOnStdinError;
  if (failOnStdinError !== undefined && typeof failOnStdinError !== 'boolean') {
    const got = failOnStdinError === null ? 'null' : typeof failOnStdinError;
    throw new GitArgumentError(`failOnStdinError must be a boolean, got ${got}`);
  }
}

/**
 * Execution hooks shared with the grammar-checked command runner in `type-git/strict`.
 *
 * Not part of the public API: the strict entry point reaches the runner's adapters and
 * internal probe paths through this accessor instead of public members.
 */
export type CliRunnerInternals = {
  readonly exec: ExecAdapter;
  readonly fs: FsAdapter;
  run(context: ExecutionContext, args: string[], opts?: RunOptions): Promise<RawResult>;
  runBytes(
    context: ExecutionContext,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult<Uint8Array>>;
  runCompanion(
    context: ExecutionContext,
    executable: CompanionExecutable,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult>;
  runCompanionBytes(
    context: ExecutionContext,
    executable: CompanionExecutable,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult<Uint8Array>>;
  probe(context: ExecutionContext, args: string[], opts?: RunOptions): Promise<RawResult>;
  runRepositoryProbe(
    context: ExecutionContext,
    args: string[],
    opts: RunOptions,
  ): Promise<RawResult>;
  observeDepthAtoi(
    context: ExecutionContext,
    opts?: RunOptions,
  ): Promise<{ bits: 32 | 64 | undefined; result: RawResult | undefined }>;
  /** The argv that `run` / `runCompanion` spawn for `args`. */
  commandArgv(
    context: ExecutionContext,
    args: string[],
    executable?: CompanionExecutable,
  ): string[];
  mapError(
    result: RawResult | RawResult<Uint8Array>,
    context: ExecutionContext,
    argv: string[],
  ): GitError | null;
  /** The environment a Git command starts with, before per-call overrides. */
  gitEnv(): Record<string, string>;
};

let internalsOf: ((runner: CliRunner) => CliRunnerInternals) | undefined;

/** Reach the runner's internal execution hooks (the strict entry point and untrusted opens). */
export function cliRunnerInternals(runner: CliRunner): CliRunnerInternals {
  // biome-ignore lint/style/noNonNullAssertion: assigned by CliRunner's static block at load.
  return internalsOf!(runner);
}

/** A copy of an execution context for audit events, with URL user information in its path hidden. */
function redactedTarget(target: ExecutionContext): ExecutionContext {
  if (target.type === 'worktree') {
    return { ...target, workdir: redactMessageUrls(target.workdir) };
  }
  if (target.type === 'bare') {
    return { ...target, gitDir: redactMessageUrls(target.gitDir) };
  }
  return { ...target };
}

/**
 * `value` as a new array of strings, or `[]` when it is undefined or null (as `??` read it before
 * these checks); another shape is refused.
 */
function optionalNames(value: unknown, what: string): string[] {
  return value === undefined || value === null ? [] : checkedNames(value, what);
}

/** `value` when it is a boolean, `false` when it is undefined or null; another value is refused. */
function checkedOptionalBoolean(value: unknown, what: string): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value !== 'boolean') {
    throw new GitArgumentError(`${what} must be a boolean`);
  }
  return value;
}

/**
 * CLI Runner for executing Git commands
 *
 * Handles:
 * - Command construction based on execution context
 * - Progress tracking from stderr (Git and LFS)
 * - Abort signal handling
 * - Error mapping
 */
export class CliRunner {
  static {
    internalsOf = (runner) => ({
      exec: runner.exec,
      fs: runner.fs,
      run: runner.run.bind(runner),
      runBytes: runner.runBytes.bind(runner),
      runCompanion: runner.runCompanion.bind(runner),
      runCompanionBytes: runner.runCompanionBytes.bind(runner),
      probe: runner.probe.bind(runner),
      runRepositoryProbe: runner.runRepositoryProbe.bind(runner),
      observeDepthAtoi: runner.observeDepthAtoi.bind(runner),
      commandArgv: (context, args, executable) =>
        executable
          ? [runner.companionBinaries[executable], ...args]
          : runner.buildArgv(context, args),
      mapError: runner.mapError.bind(runner),
      gitEnv: () => runner.buildEnv(),
    });
  }

  private readonly exec: ExecAdapter;
  private readonly fs: FsAdapter;
  private readonly gitBinary: string;
  private readonly companionBinaries: Record<CompanionExecutable, string>;
  private readonly baseEnv: Record<string, string>;
  private readonly inheritEnv: EnvInheritance | undefined;
  private readonly localizedMessages: boolean;
  private readonly pathPrefix: string[];
  private readonly home: string | undefined;
  // Not readonly: a derived runner takes over its parent's configuration and plan (see derive).
  private credential: CredentialConfig | undefined;
  private readonly credentialBridge: CredentialBridgeAdapter | undefined;
  private credentialPlan: CredentialPlan;
  /** A signal for every process this runner starts (see {@link CliRunner.withSignal}). */
  private boundSignal: AbortSignal | undefined;
  private readonly audit: AuditConfig | undefined;
  private readonly configOverrides: readonly string[];

  public constructor(adapters: RuntimeAdapters, options?: CliRunnerOptions) {
    this.exec = adapters.exec;
    this.fs = adapters.fs;
    this.credentialBridge = adapters.credential;
    this.gitBinary = options?.gitBinary ?? 'git';
    this.companionBinaries = {
      scalar: options?.companionBinaries?.scalar ?? 'scalar',
      gitk: options?.companionBinaries?.gitk ?? 'gitk',
      gitweb: options?.companionBinaries?.gitweb ?? 'gitweb.cgi',
    };
    this.baseEnv = options?.env ?? {};
    this.inheritEnv = checkedEnvInheritance(options?.inheritEnv);
    this.localizedMessages = checkedOptionalBoolean(
      options?.localizedMessages,
      'localizedMessages',
    );
    this.pathPrefix = optionalNames(options?.pathPrefix, 'pathPrefix');
    this.home = options?.home;
    this.credential = options?.credential;
    this.credentialPlan = planCredential(this.credential, this.credentialBridge);
    this.audit = options?.audit;
    this.configOverrides = optionalNames(options?.configOverrides, 'configOverrides');
  }

  /**
   * Create a new CliRunner with additional options merged
   *
   * Used to create a runner for a specific repository with custom environment
   */
  public withOptions(options: CliRunnerOptions): CliRunner {
    const env = { ...this.baseEnv };
    applyEnvOverride(env, options.env ?? {});
    return this.derive(options, env);
  }

  /**
   * The runner for one call of a command function: `env` (the call's `ExecOpts.env`) is laid
   * over the configured environment, as a context's `env` is, so type-git's own settings
   * applied after it (untranslated messages, `home`, `pathPrefix`) still hold. Without `env`
   * this runner itself is returned. Repository handles keep the runner they were created with.
   *
   * @internal
   */
  public forCall(env: Record<string, string> | undefined): CliRunner {
    if (env === undefined) {
      return this;
    }
    // Read once: a getter or proxy must not hand the merge other values than were checked.
    const entries = Object.fromEntries(
      env !== null && typeof env === 'object' && !Array.isArray(env) ? Object.entries(env) : [],
    );
    validateEnv(env === null || typeof env !== 'object' || Array.isArray(env) ? env : entries);
    const merged = { ...this.baseEnv };
    applyEnvOverride(merged, entries);
    return this.derive({}, merged);
  }

  /**
   * A runner that hands `signal` to every process it starts, unless a call passes its own, and
   * throws `GitError` with kind `Aborted` from any call the signal stopped. Runners derived from
   * it keep the signal. For the probes of a single operation, such as opening a repository; a
   * repository handle must not keep such a runner.
   *
   * @internal
   */
  public withSignal(signal: AbortSignal | undefined): CliRunner {
    if (signal === undefined) {
      return this;
    }
    const derived = this.derive({}, { ...this.baseEnv });
    derived.boundSignal = signal;
    return derived;
  }

  private derive(options: CliRunnerOptions, mergedEnv: Record<string, string>): CliRunner {
    // A string would be spread into single characters, so the shapes are checked first.
    const mergedPathPrefix = [
      ...this.pathPrefix,
      ...optionalNames(options.pathPrefix, 'pathPrefix'),
    ];
    // A value given here is checked even when it is null, which `??` would replace.
    const inheritEnv =
      options.inheritEnv === undefined
        ? this.inheritEnv
        : checkedEnvInheritance(options.inheritEnv);
    const home = options.home ?? this.home;
    const audit = options.audit ?? this.audit;

    const derived = new CliRunner(
      {
        exec: this.exec,
        fs: this.fs,
        ...(this.credentialBridge !== undefined ? { credential: this.credentialBridge } : {}),
      },
      {
        gitBinary: options.gitBinary ?? this.gitBinary,
        companionBinaries: {
          scalar: options.companionBinaries?.scalar ?? this.companionBinaries.scalar,
          gitk: options.companionBinaries?.gitk ?? this.companionBinaries.gitk,
          gitweb: options.companionBinaries?.gitweb ?? this.companionBinaries.gitweb,
        },
        env: mergedEnv,
        inheritEnv,
        localizedMessages:
          options.localizedMessages === undefined || options.localizedMessages === null
            ? this.localizedMessages
            : checkedOptionalBoolean(options.localizedMessages, 'localizedMessages'),
        pathPrefix: mergedPathPrefix,
        home,
        credential: options.credential,
        audit,
        configOverrides: [
          ...this.configOverrides,
          ...optionalNames(options.configOverrides, 'configOverrides'),
        ],
      },
    );
    // A credential configuration given for this runner replaces the parent's as a whole, so a
    // secret meant for one remote is not sent to the remotes of another repository.
    if (options.credential === undefined) {
      // The parent's plan, made from its snapshot of the configuration: planning again would read
      // the caller's object as it is now, which may have changed since.
      derived.credential = this.credential;
      derived.credentialPlan = this.credentialPlan;
    }
    derived.boundSignal = this.boundSignal;
    return derived;
  }

  /** `key=value` pairs passed with `-c`: the credential helper, then the configured overrides. */
  private configParameters(): string[] {
    // An empty helper is passed too: `credential.helper=` clears the configured helper list.
    return [...this.credentialPlan.parameters, ...this.configOverrides];
  }

  /**
   * Build command argv based on execution context
   */
  private buildArgv(context: ExecutionContext, args: string[]): string[] {
    const argv = [callerRelativeProgram(this.gitBinary, spawnCwd(context, false))];

    // Add credential helper configuration before context flags
    for (const parameter of this.configParameters()) {
      argv.push('-c', parameter);
    }

    switch (context.type) {
      case 'global':
        // No additional flags
        break;
      case 'worktree':
        argv.push('-C', context.workdir);
        break;
      case 'bare':
        argv.push('--git-dir', context.gitDir);
        break;
    }

    argv.push(...args);
    return argv;
  }

  /**
   * Build the effective environment for command execution
   *
   * Seeds the environment from the inherited (allowlisted) parent variables, then layers
   * the configured `env`, home directory, and PATH prefix overrides on top. The parent
   * process environment is never forwarded wholesale unless `inheritEnv: true` is set
   * (environment variable traversal prevention).
   */
  private buildEnv(executable?: CompanionExecutable, internal = false): Record<string, string> {
    let inheritEnv = this.inheritEnv;
    if (
      executable === 'gitk' &&
      inheritEnv !== true &&
      inheritEnv !== false &&
      typeof inheritEnv !== 'function'
    ) {
      const displayVariables = ['DISPLAY', 'XAUTHORITY'];
      inheritEnv = Array.isArray(inheritEnv)
        ? [...inheritEnv, ...displayVariables]
        : { ...inheritEnv, add: [...(inheritEnv?.add ?? []), ...displayVariables] };
    }
    const env: Record<string, string> = resolveInheritedEnv(
      process.env,
      inheritEnv,
      process.platform,
    );
    // Over the inherited variables as a per-call override is: on Windows an inherited `Path` and
    // a configured `PATH` are one variable, so they must not both reach the child.
    applyEnvOverride(env, this.baseEnv);

    // Internal probes compare Git's English diagnostics, so they stay untranslated.
    if (!this.localizedMessages || internal) {
      setEnvValue(env, 'GIT_TEXTDOMAINDIR', untranslatedTextDomainDir());
    }

    // Apply home directory override
    if (this.home) {
      env.HOME = this.home;
      // Also set USERPROFILE for Windows compatibility
      env.USERPROFILE = this.home;
    }

    // Collect all PATH prefixes
    const allPathPrefixes = [...this.pathPrefix];

    // Add credential helper path directories, if any, in helper order
    const helperDirs = this.credentialPlan.helperPaths
      .map((helperPath) => this.extractDirectory(helperPath))
      .filter((dir): dir is string => dir !== undefined && dir !== '');
    allPathPrefixes.unshift(...helperDirs);

    // Apply PATH prefix
    if (allPathPrefixes.length > 0) {
      const isWindows = process.platform === 'win32';
      const separator = isWindows ? ';' : ':';
      // On Windows, env var names are case-insensitive and PATH is commonly stored as
      // `Path`; reuse whatever case variant exists so the prefix is applied to the
      // inherited value instead of orphaning it under a duplicate `PATH` key. On other
      // platforms names are case-sensitive, so always use the canonical `PATH`.
      const pathKey = pathKeyOf(env);
      // Prepend to the already-resolved PATH (which respects the inheritEnv allowlist)
      const currentPath = env[pathKey] ?? '';
      env[pathKey] = [...allPathPrefixes, currentPath].join(separator);
    }

    // Enable GIT_TRACE when trace callback is provided (only if not already set)
    if (this.audit?.onTrace && !internal) {
      if (env.GIT_TRACE === undefined) {
        env.GIT_TRACE = '1';
      } else if (!env.GIT_TRACE || env.GIT_TRACE === '0') {
        // Warn if user explicitly disabled GIT_TRACE but provided onTrace callback
        console.warn(
          'type-git: onTrace callback provided but GIT_TRACE is disabled. ' +
            'Trace events will not be emitted.',
        );
      }
    }

    return env;
  }

  /**
   * Open the endpoint that type-git's credential helpers reach for one command, and add its
   * variables to `env`. Returns `undefined` when no helper of type-git's is configured.
   */
  private async openCredentialSession(
    signal: AbortSignal | undefined,
    controller: AbortController,
    state: CredentialResponderState,
    env: Record<string, string>,
  ): Promise<CredentialBridgeSession | undefined> {
    const { slots } = this.credentialPlan;
    if (slots.length === 0 || this.credentialBridge === undefined) {
      return undefined;
    }
    // The command's own signal also aborts the providers (AbortSignal.any needs Node.js 20.3).
    if (signal !== undefined) {
      const forward = (): void => controller.abort(signal.reason);
      if (signal.aborted) {
        forward();
      } else {
        signal.addEventListener('abort', forward, { once: true });
        controller.signal.addEventListener(
          'abort',
          () => signal.removeEventListener('abort', forward),
          { once: true },
        );
      }
    }
    let session: CredentialBridgeSession;
    try {
      session = await this.credentialBridge.listen(
        createCredentialResponder(slots, controller.signal, state),
      );
    } catch (error) {
      // Also removes the listener on the command's signal.
      controller.abort();
      throw new GitError(
        'SpawnFailed',
        `Could not open the credential endpoint: ${
          error instanceof Error ? error.message : String(error)
        }`,
        {},
      );
    }
    Object.assign(env, session.env);
    return session;
  }

  /**
   * Extract directory from a file path
   */
  private extractDirectory(filePath: string): string | undefined {
    const separator = filePath.includes('/') ? '/' : '\\';
    const lastIndex = filePath.lastIndexOf(separator);
    if (lastIndex > 0) {
      return filePath.substring(0, lastIndex);
    }
    return undefined;
  }

  /**
   * Run a Git command
   */
  /** Check filter, depth and other numeric options against every Git build, without running Git. */
  public async validateFilterOptions(
    context: ExecutionContext,
    name: 'clone' | 'submoduleUpdate',
    options: object | undefined,
    opts?: RunOptions,
  ): Promise<void> {
    await this.validateNativeOptions(context, name, options, opts);
  }

  /** Check `mainline` against every Git build, without running Git. */
  public async validateMainlineOptions(
    context: ExecutionContext,
    name: 'cherryPick' | 'revert',
    options: object | undefined,
    opts?: RunOptions,
  ): Promise<void> {
    await this.validateNativeOptions(context, name, options, opts);
  }

  /**
   * Run a probe of a builtin that requires a repository (RUN_SETUP).
   *
   * Global contexts carry no repository, so such probes would otherwise discover one from the
   * process working directory: outside a repository Git dies before parsing options, and inside
   * an unrelated one its configuration leaks in. Run them against a throwaway empty repository.
   */
  private async runRepositoryProbe(
    context: ExecutionContext,
    args: string[],
    opts: RunOptions,
  ): Promise<RawResult> {
    if (context.type !== 'global') {
      return await this.probe(context, args, opts);
    }
    if (opts.signal?.aborted) {
      return { stdout: '', stderr: '', exitCode: -1, aborted: true };
    }
    const directory = this.fs.createTempDirectory
      ? await this.fs.createTempDirectory('type-git-probe-')
      : undefined;
    const file = directory === undefined ? await this.fs.createTempFile('type-git-probe-') : '';
    const gitDir = directory ?? `${file}-repo`;
    try {
      const init = await this.probe(context, ['init', '--bare', '--quiet', gitDir], opts);
      if (init.aborted || init.exitCode !== 0) {
        return init;
      }
      return await this.probe({ type: 'bare', gitDir }, args, opts);
    } finally {
      await this.fs.deleteDirectory(gitDir);
      if (directory === undefined) {
        await this.fs.deleteFile(file);
      }
    }
  }

  /** Observe atoi using an existing file so clone stops before transport or destination creation. */
  private async observeDepthAtoi(context: ExecutionContext, opts?: RunOptions) {
    if (!this.fs.writeFile) {
      return { bits: undefined, result: undefined };
    }
    const destination = await this.fs.createTempFile('type-git-depth-profile-');
    try {
      await this.fs.writeFile(destination, '');
      const result = await this.probe(
        context,
        ['clone', '--depth=2147483648', 'type-git-depth-profile:invalid', destination],
        {
          ...(opts?.env ? { env: opts.env } : {}),
          ...(opts?.signal ? { signal: opts.signal } : {}),
        },
      );
      let bits: 32 | 64 | undefined;
      if (!result.aborted && result.exitCode === 128) {
        if (result.stderr.trim() === 'fatal: depth 2147483648 is not a positive number') {
          bits = 64;
        } else if (
          result.stderr.trim() ===
          `fatal: destination path '${destination}' already exists and is not an empty directory.`
        ) {
          bits = 32;
        }
      }
      return { bits, result };
    } finally {
      await this.fs.deleteFile(destination);
    }
  }

  /** Check depth and other numeric options of a fetch against every Git build, without running Git. */
  public async validateFetchOptions(
    context: ExecutionContext,
    options: object | undefined,
    opts?: RunOptions,
  ): Promise<void> {
    await this.validateNativeOptions(context, 'fetch', options, opts);
  }

  /**
   * Check the options against every Git build this library supports: the width of `long`, whether
   * a negative magnitude such as `-0` is read as a size, and the width that `clone --depth` reads.
   * A value that some build refuses (for example a size of 4 GiB or more, which a 32-bit `long`
   * cannot hold, or `blob:limit=-0`, which some builds read as 0) is refused, and so is a `depth`
   * or `mainline` outside 1 to 2147483647, which builds read differently; no Git process is
   * started to learn which build runs. Filters that
   * either `char` signedness accepts pass, since Git checks them while parsing its options.
   * `context` is kept for the callers' signatures.
   */
  private async validateNativeOptions(
    _context: ExecutionContext,
    name: 'clone' | 'submoduleUpdate' | 'cherryPick' | 'revert' | 'fetch',
    options: object | undefined,
    opts?: RunOptions,
  ): Promise<void> {
    validateIO(opts);
    const depth =
      name === 'clone' || name === 'fetch' || name === 'submoduleUpdate'
        ? (options as { depth?: unknown } | undefined)?.depth
        : undefined;
    const depthBits: readonly (32 | 64)[] = depth === undefined ? [64] : [64, 32];
    for (const depthAtoiBits of depthBits) {
      for (const longBits of [64, 32] as const) {
        for (const negativeMagnitudes of [false, true]) {
          const profile = { longBits, negativeMagnitudes, depthAtoiBits };
          try {
            try {
              checkOptions(name, options, { ...profile, unsignedChar: true });
            } catch (error) {
              // A filter byte that only an unsigned-char build accepts is left to Git, which
              // refuses it while parsing its options, before any transfer; the other check still
              // applies.
              if (!(error instanceof GitArgumentError)) {
                throw error;
              }
              checkOptions(name, options, { ...profile, unsignedChar: false });
            }
          } catch (error) {
            // A value a 64-bit `long` accepts (a size of 4 GiB or more) but a 32-bit one cannot
            // hold is refused with that reason, since the light API does not probe Git. The other
            // profiles only accept more than the first one, and the int range of depth and
            // mainline is checked by their rules.
            if (!(error instanceof GitArgumentError) || longBits === 64) {
              throw error;
            }
            throw new GitArgumentError(
              `${error.message} Git builds with a 64-bit C long accept this value, but one with ` +
                'a 32-bit C long (as on Windows) refuses it, so type-git refuses it on every ' +
                'build; pass it with raw() or type-git/strict, which probe the build.',
            );
          }
        }
      }
    }
  }

  /** Text execution remains independent of extra command output-mode options. */
  public async run(
    context: ExecutionContext,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult> {
    return (await this.execute(context, args, opts, false)) as RawResult;
  }

  /**
   * Run an internal capability probe.
   *
   * Probes classify Git's own diagnostics, so tracing is stripped from their environment
   * (including GIT_TRACE* variables configured by the caller) and they never reach the
   * user's audit or trace callbacks.
   */
  private async probe(
    context: ExecutionContext,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult> {
    return (await this.execute(context, args, opts, false, undefined, true)) as RawResult;
  }

  public async runBytes(
    context: ExecutionContext,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult<Uint8Array>> {
    return (await this.execute(context, args, opts, true)) as RawResult<Uint8Array>;
  }

  /** Run a standalone upstream program through the shared text execution path. */
  public async runCompanion(
    context: ExecutionContext,
    executable: CompanionExecutable,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult> {
    return (await this.execute(context, args, opts, false, executable)) as RawResult;
  }

  /** Capture standalone program output without text decoding. */
  public async runCompanionBytes(
    context: ExecutionContext,
    executable: CompanionExecutable,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult<Uint8Array>> {
    return (await this.execute(context, args, opts, true, executable)) as RawResult<Uint8Array>;
  }

  /** Validate per-call options, then spawn one Git or companion process and collect its result. */
  private async execute(
    context: ExecutionContext,
    args: string[],
    opts: RunOptions | undefined,
    binary: boolean,
    executable?: CompanionExecutable,
    internal = false,
  ): Promise<RawResult<string | Uint8Array>> {
    const bound = this.boundSignal;
    if (bound === undefined || opts?.signal !== undefined) {
      return await this.executeOnce(context, args, opts, binary, executable, internal);
    }
    const result = await this.executeOnce(
      context,
      args,
      { ...opts, signal: bound },
      binary,
      executable,
      internal,
    );
    if (result.aborted) {
      const argv = executable
        ? [this.companionBinaries[executable], ...args]
        : this.buildArgv(context, args);
      throw this.mapError(result as RawResult | RawResult<Uint8Array>, context, argv);
    }
    return result;
  }

  private async executeOnce(
    context: ExecutionContext,
    args: string[],
    opts: RunOptions | undefined,
    binary: boolean,
    executable?: CompanionExecutable,
    internal = false,
  ): Promise<RawResult<string | Uint8Array>> {
    validateIO({ stdin: opts?.stdin, env: opts?.env, failOnStdinError: opts?.failOnStdinError });
    // The target this call runs against, fixed now: later edits to the caller's object (or to an
    // event a callback received) must not change what the end event reports.
    const target: ExecutionContext = { ...context };
    const argv = executable
      ? [this.companionBinaries[executable], ...args]
      : this.buildArgv(context, args);
    validateArgv(argv);
    // Fixed with argv: `git credential fill` prints the credential, which the audit log omits,
    // and `git config` with an `extraHeader` key prints a header value, which it hides.
    const redactsStdout = printsCredential(args);
    const hidesStdout = !redactsStdout && readsExtraHeader(args);
    const listsLines = !redactsStdout && listsConfigByLine(args);
    const { signal, onProgress, onLfsProgress, env: envOverride } = opts ?? {};

    if (signal?.aborted) {
      return {
        stdout: binary ? new Uint8Array(0) : '',
        stderr: '',
        exitCode: -1,
        aborted: true,
      } as RawResult<string | Uint8Array>;
    }

    const env = this.buildEnv(executable, internal);

    // Apply per-call environment overrides (e.g. GIT_LFS_SKIP_SMUDGE) on top of
    // the resolved environment.
    if (envOverride) {
      applyEnvOverride(env, envOverride);
    }

    const cwd = spawnCwd(context, executable !== undefined);
    if (cwd !== undefined) {
      // Relative PATH entries name directories next to the caller, not inside the repository.
      anchorSearchPath(env);
    }

    // Internal probes match diagnostics exactly; trace output would corrupt them.
    if (internal) {
      stripTraceEnv(env);
    }
    const audit = internal ? undefined : this.audit;

    const parameters = executable ? this.configParameters() : [];
    if (parameters.length > 0) {
      // Companion programs spawn Git themselves; pass the same config overrides through its environment protocol.
      const quote = (value: string): string => `'${value.replace(/['!]/g, "'\\$&'")}'`;
      const quoted = parameters.map(quote).join(' ');
      env.GIT_CONFIG_PARAMETERS = env.GIT_CONFIG_PARAMETERS
        ? `${env.GIT_CONFIG_PARAMETERS} ${quoted}`
        : quoted;
    }

    // Enable LFS progress output to stderr when LFS progress callback is provided
    if (onLfsProgress) {
      env.GIT_LFS_FORCE_PROGRESS = '1';
    }

    // Capture start timestamp for duration calculation
    const startTimestamp = Date.now();

    // Emit audit start event (before the credential endpoint opens, so a throwing callback
    // leaves nothing open)
    if (audit?.onAudit) {
      audit.onAudit({
        type: 'start',
        timestamp: startTimestamp,
        // A copy (with credentials redacted): a callback that edits the event must not change the
        // validated argv that is spawned.
        argv: redactArgv(argv),
        // A copy: a callback that edits the event must not redirect later commands.
        context: redactedTarget(target),
      });
    }

    // type-git's own credential helpers reach this process through a per-command endpoint.
    // Variables inherited from an outer type-git process must not lead a helper to its endpoint.
    delete env[CREDENTIAL_ADDRESS_ENV];
    delete env[CREDENTIAL_TOKEN_ENV];
    const credentialState: CredentialResponderState = { failed: false };
    const credentialController = new AbortController();
    let credentialSession: CredentialBridgeSession | undefined;
    // Cleanup failures (such as a temporary directory that cannot be removed) must not replace
    // Git's result or the original error: they are reported on the audit end event instead.
    let cleanupError: { error: unknown } | undefined;
    const closeCredentialSession = async (): Promise<void> => {
      credentialController.abort();
      try {
        await credentialSession?.close();
      } catch (error) {
        cleanupError = { error };
      }
    };

    // Buffer for handling carriage return lines (LFS uses \r for in-place updates)
    let stderrBuffer = '';
    let stdoutBuffer = '';

    // Determine if we need stderr streaming
    const needsStderrStreaming = onProgress || onLfsProgress || audit?.onTrace;

    let result: Omit<Awaited<ReturnType<ExecAdapter['spawn']>>, 'stdout'> & {
      stdout: string | Uint8Array;
    };
    try {
      // Opened inside the try, so that a failure still emits the audit end event.
      if (!internal) {
        credentialSession = await this.openCredentialSession(
          signal,
          credentialController,
          credentialState,
          env,
        );
      }
      const spawnProcess:
        | ((
            options: SpawnOptions,
            handlers?: StreamHandler,
          ) => Promise<SpawnResult<string | Uint8Array>>)
        | undefined = binary ? this.exec.spawnBytes : this.exec.spawn;
      if (!spawnProcess) {
        throw new GitError(
          'CapabilityMissing',
          'The selected execution adapter does not support binary stdout',
        );
      }
      result = await spawnProcess.call(
        this.exec,
        {
          argv,
          stdin: opts?.stdin,
          env,
          // The env above is already fully resolved (including any inherited variables),
          // so the adapter must not merge the parent environment on top of it.
          inheritEnv: false,
          cwd,
          signal,
        },
        needsStderrStreaming
          ? {
              // `git lfs fetch`, `pull`, `push` and `checkout` print their progress meter to
              // stdout (only Git's own transfers, hooks and filters print it to stderr), so
              // stdout is scanned for LFS progress lines too. Only the LFS parser sees it.
              ...(onLfsProgress && !binary
                ? {
                    onStdout: (chunk: string) => {
                      stdoutBuffer += chunk;
                      const lines = stdoutBuffer.split(LINE_SEPARATOR_PATTERN);
                      stdoutBuffer = lines.pop() ?? '';
                      for (const line of lines) {
                        processProgressLine(line, undefined, onLfsProgress);
                      }
                    },
                  }
                : {}),
              onStderr: (chunk: string) => {
                // Accumulate chunk into buffer
                stderrBuffer += chunk;

                // Process complete lines (split by \r or \n)
                // Keep incomplete line in buffer
                const lines = stderrBuffer.split(LINE_SEPARATOR_PATTERN);
                stderrBuffer = lines.pop() ?? '';

                for (const line of lines) {
                  this.processStderrLine(line, onProgress, onLfsProgress, audit?.onTrace);
                }
              },
            }
          : undefined,
      );

      // Process any remaining content in buffer
      if (stderrBuffer.trim() && needsStderrStreaming) {
        this.processStderrLine(stderrBuffer, onProgress, onLfsProgress, audit?.onTrace);
      }
      if (stdoutBuffer.trim() && onLfsProgress && !binary) {
        processProgressLine(stdoutBuffer, undefined, onLfsProgress);
      }
    } catch (error) {
      await closeCredentialSession();
      // Emit audit end event for spawn failures
      if (audit?.onAudit) {
        const endTimestamp = Date.now();
        audit.onAudit({
          type: 'end',
          timestamp: endTimestamp,
          argv: redactArgv(argv),
          context: redactedTarget(target),
          stdout: '',
          stderr: redactText(error instanceof Error ? error.message : String(error)),
          exitCode: -1,
          aborted: signal?.aborted ?? false,
          duration: endTimestamp - startTimestamp,
          ...(cleanupError ? { cleanupError: cleanupError.error } : {}),
        });
      }
      if (error instanceof GitError && error.kind === 'OutputTooLarge' && !error.context.argv) {
        // The adapter does not know the target; name the command as for other failures.
        // Kept as OutputTooLarge even when the signal fired too: the output was the failure.
        throw new GitError(error.kind, error.message, {
          argv,
          ...(error.context.stderr === undefined ? {} : { stderr: error.context.stderr }),
          ...(target.type === 'worktree'
            ? { workdir: target.workdir }
            : target.type === 'bare'
              ? { gitDir: target.gitDir }
              : {}),
        });
      }
      if (error instanceof GitError) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      // A repository directory removed (or replaced by a file) after the handle was made: Node and
      // Bun then word it as a problem of the program (`spawn git ENOENT`, `spawn ENOTDIR`), so
      // name the directory instead.
      let cwdProblem: string | undefined;
      if (!signal?.aborted && cwd !== undefined && SPAWN_NOT_FOUND.test(reason)) {
        try {
          // `<dir>/.` exists only when `<dir>` is a directory, except on Windows, which drops a
          // trailing `.` from a path (Node and Bun then also word a file as `spawn git ENOENT`),
          // so there the path is also read as a file.
          cwdProblem = !(await this.fs.exists(cwd))
            ? 'does not exist'
            : !(await this.fs.exists(`${cwd}/.`)) ||
                (process.platform === 'win32' && (await this.isFile(cwd)))
              ? 'is not a directory'
              : undefined;
        } catch {
          // An FsAdapter that cannot tell leaves the runtime's message as it is.
        }
      }
      throw new GitError(
        signal?.aborted ? 'Aborted' : 'SpawnFailed',
        cwdProblem ? `The repository directory ${cwdProblem}: ${cwd} (${reason})` : reason,
        {
          argv,
          ...(target.type === 'worktree'
            ? { workdir: target.workdir }
            : target.type === 'bare'
              ? { gitDir: target.gitDir }
              : {}),
        },
      );
    }

    await closeCredentialSession();

    // Emit audit end event
    if (audit?.onAudit) {
      const endTimestamp = Date.now();
      audit.onAudit({
        type: 'end',
        timestamp: endTimestamp,
        argv: redactArgv(argv),
        context: redactedTarget(target),
        // `git credential fill` prints the credential: the caller gets it, the audit log does not.
        ...(redactsStdout
          ? { stdout: '' }
          : {
              stdout:
                typeof result.stdout !== 'string'
                  ? ''
                  : result.stdout !== '' &&
                      (hidesStdout || (listsLines && listsSecretConfig(result.stdout)))
                    ? REDACTED
                    : redactStdout(result.stdout),
              ...(typeof result.stdout === 'string'
                ? {}
                : { stdoutBytes: new Uint8Array(result.stdout) }),
            }),
        stderr: redactText(result.stderr),
        exitCode: result.exitCode,
        ...(result.signal ? { signal: result.signal } : {}),
        aborted: result.aborted,
        duration: endTimestamp - startTimestamp,
        ...(cleanupError ? { cleanupError: cleanupError.error } : {}),
      });
    }

    // A provider that threw (or answered with an invalid credential) explains a failed command
    // better than Git's authentication error does. When a later helper answered and the command
    // succeeded, the success stands (as documented on CredentialConfig.provider): the work Git
    // did is not reported as failed.
    if (credentialState.failed && result.exitCode !== 0 && !result.aborted) {
      throw credentialState.error;
    }

    // A non-zero exit already reports the failure (and keeps its own error kind), so only a run
    // that otherwise succeeded becomes StdinWriteFailed.
    if (
      opts?.failOnStdinError === true &&
      result.stdinError &&
      !result.aborted &&
      !result.signal &&
      result.exitCode === 0
    ) {
      throw new GitError(
        'StdinWriteFailed',
        `Git closed standard input before reading all of it (${result.stdinError})`,
        {
          argv,
          exitCode: result.exitCode,
          ...(result.signal ? { signal: result.signal } : {}),
          stdout: typeof result.stdout === 'string' ? result.stdout : '',
          stderr: result.stderr,
          ...(target.type === 'worktree' && { workdir: target.workdir }),
          ...(target.type === 'bare' && { gitDir: target.gitDir }),
        },
      );
    }

    return {
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      ...(result.signal ? { signal: result.signal } : {}),
      aborted: result.aborted,
      ...(result.stdinError ? { stdinError: result.stdinError } : {}),
    } as RawResult<string | Uint8Array>;
  }

  /**
   * Process a single line from stderr for progress and trace callbacks
   */
  private processStderrLine(
    line: string,
    onProgress: ((progress: GitProgress) => void) | undefined,
    onLfsProgress: ((progress: LfsProgress) => void) | undefined,
    onTrace: AuditConfig['onTrace'],
  ): void {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }

    // Check for trace output (GIT_TRACE lines start with specific patterns)
    if (onTrace && GIT_TRACE_PATTERN.test(trimmed)) {
      onTrace({
        timestamp: Date.now(),
        line: redactText(trimmed),
      });
      return;
    }

    // Process progress lines
    processProgressLine(line, onProgress, onLfsProgress);
  }

  /**
   * Map Git result to GitError if needed
   */
  public mapError(
    given: RawResult | RawResult<Uint8Array>,
    context: ExecutionContext,
    argv: string[],
  ): GitError | null {
    if (!given.aborted && given.exitCode === 0) {
      // Nothing to report: the output (possibly a large byte buffer) is not decoded.
      return null;
    }
    // A call that read stdout as bytes (runBytes, runNames, strict `stdout: 'bytes'`) can end
    // here, for example when a bound signal aborts it: the error's stdout is text either way.
    const result: RawResult =
      typeof given.stdout === 'string'
        ? (given as RawResult)
        : { ...given, stdout: plainText(decodeEscaped(given.stdout)) };
    if (result.aborted) {
      return new GitError('Aborted', 'Command was aborted', {
        argv,
        exitCode: result.exitCode,
        ...(result.signal ? { signal: result.signal } : {}),
        stdout: result.stdout,
        stderr: result.stderr,
        ...(context.type === 'worktree' && { workdir: context.workdir }),
        ...(context.type === 'bare' && { gitDir: context.gitDir }),
      });
    }

    if (result.exitCode !== 0) {
      const kind = this.classifyError(result);
      // Read from the lines Git and git-lfs wrote as messages: trace output (GIT_TRACE, onTrace,
      // GIT_CURL_VERBOSE, ...) quotes requests, answers and bodies that would change the category.
      // Worked out once, since stderr can be long (a hook's report).
      const ownLines = messageLines(result.stderr);
      const message = withMessageDetails(
        this.extractErrorMessage(result, argv, ownLines),
        result.stdout,
        // Git's own lines only: not a trace line's echo of an argument, nor a traced body.
        ownLines.join('\n'),
      );
      // merge, rebase, cherry-pick and revert report a conflict on stdout (see STDOUT_CONFLICT)
      // and only `error: could not apply ...` (or nothing about it) on stderr.
      const messages = ownLines.join('\n');
      // A server's text (`remote: ` lines) can hold a proxy's 407 line after a carriage return,
      // which the lines above split off: a 407 counts only where Git's own line says it.
      const detected =
        PROXY_AUTHENTICATION_LINE.test(messages) && !hasProxyAuthenticationRequired(result.stderr)
          ? detectErrorCategory(
              ownLines.filter((line) => !PROXY_AUTHENTICATION_LINE.test(line)).join('\n'),
            )
          : detectErrorCategory(messages);
      const fromStderr =
        detected === 'unknown' &&
        lfsSubcommand(argv) === 'unlock' &&
        LFS_UNLOCK_REQUEST_NETWORK.test(messages)
          ? 'network'
          : detected;
      // A lock server's refusal of `git lfs lock` or `unlock` is worded by the server, so only the
      // command tells it apart (see GitError.lfsLockFailure).
      const lockFailure = fromStderr === 'unknown' ? lfsLockFailure(argv, messages) : undefined;
      const category =
        fromStderr === 'unknown' &&
        // `rebase --continue` with unmerged paths prints its refusal on stdout.
        (STDOUT_CONFLICT.test(result.stdout) || rebaseUnresolved(result.stdout))
          ? 'conflict'
          : lockFailure === 'lock-refused' || lockFailure === 'unlock-refused'
            ? 'permission'
            : fromStderr;

      return new GitError(
        kind,
        message,
        {
          argv,
          exitCode: result.exitCode,
          ...(result.signal ? { signal: result.signal } : {}),
          stdout: result.stdout,
          stderr: result.stderr,
          ...(context.type === 'worktree' && { workdir: context.workdir }),
          ...(context.type === 'bare' && { gitDir: context.gitDir }),
        },
        category,
      );
    }

    return null;
  }

  /**
   * Whether `path`, which `exists()` and `exists(path + '/.')` both report, is a file, asked of the
   * adapter's `isDirectory` without reading `path`. Used on Windows, where a trailing `.` does not
   * tell the two apart. `false` when the adapter has no `isDirectory`.
   */
  private async isFile(path: string): Promise<boolean> {
    const { isDirectory } = this.fs;
    if (isDirectory === undefined) {
      return false;
    }
    try {
      return !(await isDirectory.call(this.fs, path));
    } catch {
      return false;
    }
  }

  /**
   * Classify error type based on stderr content
   */
  private classifyError(result: RawResult): GitErrorKind {
    const stderr = result.stderr.toLowerCase();
    if (result.signal) {
      return 'NonZeroExit';
    }

    // Spawn failures (usually exit code -1 or specific patterns)
    if (result.exitCode === -1 || stderr.includes('command not found')) {
      return 'SpawnFailed';
    }

    // All other non-zero exits
    return 'NonZeroExit';
  }

  /**
   * Extract user-friendly error message from stderr
   */
  private extractErrorMessage(
    result: RawResult,
    argv: readonly string[] = [],
    // Trace lines and the commands they echo are not messages.
    ownLines: readonly string[] = messageLines(result.stderr),
  ): string {
    const stderr = ownLines.join('\n').trim();
    // A refusal to overwrite local changes keeps the paths Git lists after it, also where a later
    // line (`fatal: cherry-pick failed`, rebase's `Could not detach HEAD`) would be the message.
    const overwrite = localChangesMessage(ownLines);
    if (overwrite !== undefined) {
      // `submodule update` ends with the submodule it could not check out, whose paths those are.
      const submodule = ownLines.find((line) => /^fatal: .*\bsubmodule path '/.test(line));
      return submodule === undefined
        ? overwrite
        : `${submodule.slice('fatal: '.length)}\n${overwrite}`;
    }

    // An HTTP(S) failure whose answer held text: Git's own line, then the server's (see there).
    const http = httpFailureMessage(ownLines);
    if (http !== undefined) {
      return http;
    }

    // Look for "fatal:" or "error:" prefixed messages: Git's own, not one a remote's hook printed
    // (`remote: fatal: ...`, `remote: error: ...`), which is a reason; a remote's line is the
    // message only when Git printed neither.
    const ownError = ownLines.some(isOwnErrorLine);
    const ownFatal = ownLines.some(isOwnFatalLine);
    const fatalStarts = ownFatal
      ? isOwnFatalLine
      : ownError
        ? () => false
        : (line: string) => FATAL_ERROR_PATTERN.test(line);
    const fatalMatch = ownLines.find(fatalStarts)?.match(FATAL_ERROR_PATTERN);
    const fatalMessage = fatalMatch?.[1];
    const errorStarts = ownError ? isOwnErrorLine : (line: string) => ERROR_PATTERN.test(line);
    const errorMatch = (ownLines.find(errorStarts) ?? stderr).match(ERROR_PATTERN);
    const errorMessage = errorMatch?.[1];
    if (fatalMessage && SEQUENCER_SUMMARY.test(fatalMessage)) {
      // cherry-pick and revert end every refusal with `fatal: <command> failed` after the
      // `error:` line that says why (a merge commit without -m, unmerged files, no operation in
      // progress, ...), so that line is the message: the last line that starts with `error:`,
      // not an `error:` inside an earlier hint or warning line.
      const reason = [...stderr.matchAll(SEQUENCER_REASON)].at(-1)?.[1];
      return reason ?? fatalMessage;
    }
    if (fatalMessage && FATAL_SUMMARY.test(fatalMessage.trim()) && errorMessage) {
      const fatalIndex = ownLines.findIndex(fatalStarts);
      const errorIndex = ownLines.findIndex(errorStarts);
      if (errorIndex !== -1 && errorIndex < fatalIndex) {
        const message = continuedMessage(ownLines, errorStarts, errorMessage);
        return isPushSummary(message, ownLines, result.stdout)
          ? withPushReasons(message, ownLines, result.stdout)
          : message;
      }
    }
    const lfsSummary = fatalMessage
      ? -1
      : ownLines.findIndex((line) => LFS_TRANSFER_SUMMARY.test(line));
    if (lfsSummary !== -1) {
      // git-lfs closes a failed transfer with that line after the reasons (`[<oid>] Object does
      // not exist: [404] ...`, `batch response: ...`, `LFS: Get ...: EOF`), which come first.
      // An `error:` inside a reason (`batch response: Fatal error: ...`) is not the message.
      const reasons = ownLines
        .slice(0, lfsSummary)
        .filter((line) => line.trim() !== '' && !LFS_NOT_A_REASON.test(line))
        .map((line) => line.trimEnd());
      const summary = (ownLines[lfsSummary] as string).trim().replace(/^error: /i, '');
      return [...limitedList(reasons), summary].join('\n');
    }
    if (fatalMessage) {
      // `fatal: Exiting because of an unresolved conflict.` follows the line naming the step.
      return (
        sshFailureMessage(ownLines, fatalMessage, result.stderr) ??
        unresolvedConflictReason(ownLines) ??
        continuedMessage(ownLines, fatalStarts, fatalMessage)
      );
    }

    if (errorMessage) {
      const message = continuedMessage(ownLines, errorStarts, errorMessage);
      return isPushSummary(message, ownLines, result.stdout)
        ? withPushReasons(message, ownLines, result.stdout)
        : message;
    }

    // Return the first line, or a generic message. The ref lines a fetch prints first (`git pull`
    // fetches before it says why it cannot merge) are skipped, and so is git-lfs's warning that
    // the server has no locking API, which `lfs push` prints before the reason it failed.
    const lines = stderr.split('\n').filter((line) => line.trim() !== '');
    const firstLine = lines.find(
      (line) => !(FETCH_REPORT_LINE.test(line) || LFS_NOT_A_REASON.test(line)),
    );
    if (
      firstLine &&
      (runsCommand(argv, 'commit') ||
        (runsCommand(argv, 'merge') && NOT_COMMITTING_MERGE.test(lines.at(-1) ?? '')))
    ) {
      // A commit hook that refused (pre-commit, commit-msg, and pre-merge-commit for a merge)
      // leaves Git silent: builtin/commit.c returns 1 without a message, and builtin/merge.c's
      // abort_commit() adds only `Not committing merge; ...` after the hook's lines. So every line
      // is the hook's report (a linter's list of problems), kept as it was printed.
      return limitedList(lines.map((line) => line.trimEnd())).join('\n');
    }
    if (firstLine) {
      return continuedMessage(
        ownLines,
        (line) => line.trim() === firstLine.trim(),
        firstLine.trim(),
      );
    }
    // git-lfs prints some refusals on stdout and nothing on stderr (`At least one ref must be
    // supplied without --all`, the objects a push is missing, `git lfs install`'s conflict with an
    // existing filter, `Not in a Git repository.`): commands/command_push.go, uploader.go,
    // command_install.go and commands.go, which `Print` them before `ExitWithCode`.
    if (runsCommand(argv, 'lfs')) {
      // Hidden by the rules for standard output (a secret config value too), before the message's
      // own redaction, which knows only the rules for standard error.
      const printed = redactStdout(result.stdout)
        .split(/\r?\n/)
        .map((line) => line.trimEnd().replace(SECRET_HEADER_LINE, `$1${REDACTED_VALUE}`))
        .filter((line) => line.trim() !== '' && !LFS_NOT_A_REASON.test(line));
      if (printed.length > 0) {
        return limitedList(printed).join('\n');
      }
    }
    // `stash pop`/`stash apply`, and a `pull` that merged into a conflict, report the conflict
    // only on stdout (the pull after the ref lines of its fetch), and so does `rebase --continue`
    // with unmerged paths.
    const conflict =
      /^CONFLICT \(.*$/m.exec(result.stdout)?.[0] ??
      (rebaseUnresolved(result.stdout)
        ? 'You must edit all merge conflicts and then mark them as resolved using git add'
        : undefined);
    // `git commit` with nothing to commit says so only at the end of the status it prints on
    // stdout (`nothing to commit, working tree clean`, `no changes added to commit ...`).
    const lastStdoutLine =
      lines.length === 0 && runsCommand(argv, 'commit')
        ? result.stdout
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line !== '')
            .at(-1)
        : undefined;
    const nothingToCommit =
      lastStdoutLine !== undefined && NOTHING_TO_COMMIT.test(lastStdoutLine)
        ? lastStdoutLine
        : undefined;
    return (
      conflict ??
      lines[0] ??
      nothingToCommit ??
      (result.signal
        ? `Git was stopped by ${result.signal}`
        : `Git exited with code ${result.exitCode}`)
    );
  }

  /**
   * Run a command and throw on error
   */
  public checkResult(
    context: ExecutionContext,
    args: string[],
    result: RawResult | RawResult<Uint8Array>,
  ): void {
    const error = this.mapError(result, context, this.buildArgv(context, args));
    if (error) {
      throw error;
    }
  }

  public async runOrThrow(
    context: ExecutionContext,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult> {
    const result = await this.run(context, args, opts);
    const error = this.mapError(result, context, this.buildArgv(context, args));

    if (error) {
      throw error;
    }

    return result;
  }

  /**
   * {@link run} for a command whose stdout holds file names: see {@link runNamesOrThrow}.
   */
  public async runNames(
    context: ExecutionContext,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult> {
    if (this.exec.spawnBytes === undefined) {
      return await this.run(context, args, opts);
    }
    const bytes = await this.runBytes(context, args, opts);
    return { ...bytes, stdout: decodeEscaped(bytes.stdout) };
  }

  /**
   * {@link runOrThrow} for a command whose stdout holds file names: stdout is read as bytes and
   * decoded by `decodeEscaped()`, so a byte of a name that is not valid UTF-8 stays apart (see
   * `internal/path-bytes.ts`). Pass each file name it holds through `pathText()` and any other
   * text through `plainText()`. An execution adapter without `spawnBytes` reads stdout as text.
   */
  public async runNamesOrThrow(
    context: ExecutionContext,
    args: string[],
    opts?: RunOptions,
  ): Promise<RawResult> {
    const result = await this.runNames(context, args, opts);
    if (result.exitCode === 0 && !result.aborted) {
      return result;
    }
    const error = this.mapError(
      { ...result, stdout: plainText(result.stdout) },
      context,
      this.buildArgv(context, args),
    );
    if (error) {
      throw error;
    }
    return result;
  }
}

/**
 * The message Git began on the first of `lines` that `starts` matches, with the lines that carry
 * it on: when that line ends with `:` (a list follows, as `git add` prints the ignored paths) or
 * without closing punctuation (Git wrapped the sentence, as `git rm` does), the lines after it up
 * to one Git prefixes, an empty line, a push's `To <url>` or `Everything up-to-date`, or progress
 * (`Receiving objects: 10% ...`); past `MESSAGE_LIST_LIMIT` (20) lines the rest is counted, as
 * for the paths of a refusal (a hook can print many lines on stderr). The first line is trimmed and the
 * others lose their trailing spaces (a remote pads its lines; a listed path keeps its indent); the
 * lines are joined by line feeds.
 */
/** builtin/merge.c abort_commit()'s last line, after a pre-merge-commit or commit-msg hook refused. */
const NOT_COMMITTING_MERGE = /^Not committing merge; use 'git commit' to complete the merge\.\s*$/;

function continuedMessage(
  lines: readonly string[],
  starts: (line: string) => boolean,
  message: string,
): string {
  const first = message.trim();
  const index = lines.findIndex(starts);
  if (index === -1 || !MESSAGE_CONTINUES.test(first)) {
    return first;
  }
  const rest: string[] = [];
  for (const line of lines.slice(index + 1)) {
    if (MESSAGE_CONTINUATION_END.test(line)) {
      break;
    }
    rest.push(line.trimEnd());
  }
  return [first, ...limitedList(rest)].join('\n');
}

/**
 * A refused push's closing line with the reasons Git printed before it: each ` ! [...]` ref status
 * line (or `!` line on stdout with `--porcelain`), and the remote's own lines (a hook's message)
 * when the remote refused, joined by `; ` with runs of white space as one space.
 */
function withPushReasons(message: string, lines: readonly string[], stdout: string): string {
  // With --porcelain Git prints the ref lines on stdout instead (`!<TAB><src>:<dst><TAB><why>`).
  const rejected = [
    ...lines.filter((line) => PUSH_REJECTED_LINE.test(line)),
    ...stdout.split('\n').filter((line) => line.startsWith('!\t')),
  ].map((line) => line.trim().replace(/\s+/g, ' '));
  if (rejected.length === 0) {
    return message;
  }
  const remote = rejected.some((line) => /^! (?:\S+ )?\[remote rejected\]/.test(line))
    ? lines
        .filter((line) => line.startsWith('remote: ') && !REMOTE_PROGRESS.test(line.trim()))
        .map((line) => line.trim())
    : [];
  return `${message}: ${[...limitedList(rejected), ...limitedList(remote)].join('; ')}`;
}

/**
 * remote-curl's own line for a failed first request: `fatal: unable to access '<url>': <reason>`,
 * `fatal: repository '<url>' not found` (HTTP 404) or `fatal: Authentication failed for '<url>'`.
 */
const HTTP_FAILURE_LINE =
  /^fatal: (?:unable to access '.*'(?: with http\.pinnedPubkey configuration)?: |repository '.*' not found$|Authentication failed for ')/;

/**
 * The message of a failed HTTP(S) request whose answer held text: remote-curl prints that text
 * (http.c show_http_message(), the body of a `text/plain` answer) on `remote: ` lines right before
 * its own `fatal:` line. The server writes that text, and it may hold `fatal:` or `error:` lines
 * of its own that would otherwise be taken for Git's, so Git's line comes first and the server's
 * lines follow it as they were printed, with their `remote: `. `undefined` where no such lines
 * come before remote-curl's own line.
 */
function httpFailureMessage(lines: readonly string[]): string | undefined {
  const own = lines.findIndex((line) => HTTP_FAILURE_LINE.test(line));
  if (own === -1) {
    return undefined;
  }
  let start = own;
  while (start > 0 && (lines[start - 1] as string).startsWith('remote:')) {
    start--;
  }
  const server = lines
    .slice(start, own)
    .map((line) => line.trimEnd())
    .filter((line) => line !== 'remote:');
  if (!server.some((line) => FATAL_ERROR_PATTERN.test(line) || ERROR_PATTERN.test(line))) {
    // Only a server's text that could pass for Git's own lines changes the message.
    return undefined;
  }
  const message = (lines[own] as string).trim().slice('fatal: '.length);
  return [message, ...limitedList(server)].join('\n');
}

/** A `fatal:` line Git printed itself, not one of the remote's lines (`remote: fatal: ...`). */
function isOwnFatalLine(line: string): boolean {
  return !line.startsWith('remote:') && FATAL_ERROR_PATTERN.test(line);
}

/** An `error:` line Git printed itself, not one of the remote's lines (`remote: error: ...`). */
function isOwnErrorLine(line: string): boolean {
  return !line.startsWith('remote:') && ERROR_PATTERN.test(line);
}

/** Whether `argv` (`git [<global options>] <command> ...`) runs `command`. */
function runsCommand(argv: readonly string[], command: string): boolean {
  const args = argv.slice(1);
  return args[commandWordIndex(args)] === command;
}

/**
 * Whether `message` closes a refused push: Git's English closing line, or (when Git translates it,
 * with `localizedMessages: true`) an `error:` line after the ` ! [...]` ref status lines, which
 * transport.c prints untranslated.
 */
function isPushSummary(message: string, lines: readonly string[], stdout: string): boolean {
  if (PUSH_SUMMARY.test(message)) {
    return true;
  }
  // With --porcelain the ref lines are on stdout, so an `error:` line closes them.
  if (stdout.split('\n').some((line) => line.startsWith('!\t'))) {
    return true;
  }
  const rejected = lines.findIndex((line) => PUSH_REJECTED_LINE.test(line));
  return (
    rejected !== -1 &&
    lines.findIndex((line, index) => index > rejected && isOwnErrorLine(line)) ===
      lines.findIndex(isOwnErrorLine)
  );
}
