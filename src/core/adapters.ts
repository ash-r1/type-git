/**
 * Runtime adapter interfaces for cross-platform support (Node/Deno/Bun)
 *
 * This module defines:
 * - ExecAdapter: Process execution abstraction (#15)
 * - FsAdapter: Filesystem operations abstraction (#16)
 * - Related types and options
 */

import type { Capabilities } from './types.js';

// =============================================================================
// ExecAdapter (#15: ExecAdapter インターフェース定義)
// =============================================================================

/**
 * Options for spawning a process
 */
export type SpawnOptions = {
  /** Command and arguments (first element is the command) */
  argv: string[];
  /** UTF-8 text or raw bytes to write to standard input, then close it. */
  stdin?: string | Uint8Array;
  /** Additional environment variables */
  env?: Record<string, string>;
  /**
   * Whether to merge the parent process environment underneath `env`.
   *
   * - `true` (default when omitted): the parent environment is merged underneath `env`,
   *   so the child inherits the full parent environment with `env` overrides on top.
   * - `false`: the child receives only the variables in `env` (and nothing from the
   *   parent process). This prevents implicit environment variable traversal — used by
   *   {@link CliRunner}, which resolves the inherited variables itself.
   */
  inheritEnv?: boolean;
  /** Working directory */
  cwd?: string;
  /**
   * AbortSignal for cancellation. The built-in adapters send `killSignal` to the process and, on
   * POSIX systems, to its descendants that are still in its process group (as a terminal's Ctrl-C
   * does): Git does not stop its remote helper (`git remote-http`) itself, which would otherwise
   * keep its connection open. On Windows they end the process and then, through Windows
   * PowerShell without waiting for it, the descendants created while it ran. A custom adapter
   * decides for itself.
   */
  signal?: AbortSignal;
  /**
   * Kill signal to use when aborting (default: SIGTERM). The runner never sets it: Git removes
   * its lock files on SIGTERM, while SIGKILL leaves them behind.
   */
  killSignal?: 'SIGTERM' | 'SIGKILL';
};

/**
 * Result from spawning a process
 */
export type SpawnResult<Output = string> = {
  /** Standard output */
  stdout: Output;
  /** Standard error */
  stderr: string;
  /** Exit code (-1 if unknown) */
  exitCode: number;
  /** Signal that terminated the process (if any) */
  signal?: string;
  /** Whether the process was aborted via AbortSignal */
  aborted: boolean;
  /**
   * Set when writing `stdin` failed because the child closed its standard input before reading
   * all of it (for example `EPIPE`, `ENOTCONN` on macOS, `EOF` on Windows, or `BrokenPipe`): the
   * error code or name.
   * The exit result is still the child's own. Leave it unset when the write succeeded, when there
   * was no input, or when the runtime cannot observe the failure.
   */
  stdinError?: string;
};

/**
 * Stream handler for incremental output
 *
 * Used for progress tracking and real-time output processing.
 */
export type StreamHandler = {
  /** Called when stdout data is received */
  onStdout?: (chunk: string) => void;
  /** Called when stderr data is received */
  onStderr?: (chunk: string) => void;
};

/**
 * Handle to a spawned process
 *
 * Allows streaming output and waiting for completion.
 * Implements AsyncDisposable for use with `await using`.
 *
 * @example
 * ```typescript
 * // Traditional usage
 * const handle = adapter.spawnStreaming({ argv: ['git', 'fetch'] });
 * try {
 *   for await (const line of handle.stdout) { console.log(line); }
 * } finally {
 *   handle.kill();
 * }
 *
 * // With await using (recommended)
 * await using handle = adapter.spawnStreaming({ argv: ['git', 'fetch'] });
 * for await (const line of handle.stdout) { console.log(line); }
 * // Automatically disposed when scope exits
 * ```
 */
export interface SpawnHandle extends AsyncDisposable {
  /** Async iterator for stdout lines */
  readonly stdout: AsyncIterable<string>;
  /** Async iterator for stderr lines */
  readonly stderr: AsyncIterable<string>;
  /** Wait for process completion */
  wait(): Promise<SpawnResult>;
  /**
   * Kill the process. The built-in adapters also stop its descendants (in its process group on
   * POSIX), as for an abort (see {@link SpawnOptions.signal}); so does disposing the handle.
   */
  kill(signal?: 'SIGTERM' | 'SIGKILL'): void;
}

/**
 * Adapter interface for process execution
 *
 * Abstracts process spawning across Node.js, Deno, and Bun.
 */
export interface ExecAdapter {
  /**
   * Get the capabilities of this runtime
   */
  getCapabilities(): Capabilities;

  /**
   * Spawn a process and wait for completion
   *
   * @param options - Spawn options
   * @param handlers - Optional stream handlers for real-time output
   * @returns Promise resolving to spawn result
   */
  spawn(options: SpawnOptions, handlers?: StreamHandler): Promise<SpawnResult>;

  /** Capture stdout bytes without text decoding; optional for custom adapters. */
  spawnBytes?(
    options: SpawnOptions,
    handlers?: Pick<StreamHandler, 'onStderr'>,
  ): Promise<SpawnResult<Uint8Array>>;

  /**
   * Spawn a process with streaming support
   *
   * @param options - Spawn options
   * @returns Handle to the spawned process
   */
  spawnStreaming?(options: SpawnOptions): SpawnHandle;
}

// =============================================================================
// FsAdapter (#16: FsAdapter インターフェース定義)
// =============================================================================

/**
 * Options for tailing a file
 */
export type TailOptions = {
  /** Path to the file to tail */
  filePath: string;
  /** AbortSignal for cancellation */
  signal?: AbortSignal;
  /** Callback for each new line */
  onLine: (line: string) => void;
  /** Start offset in bytes (default: 0) */
  startOffset?: number;
  /** Polling interval in milliseconds (default: 100) */
  pollInterval?: number;
};

/**
 * Handle to a tail operation
 *
 * Implements AsyncDisposable for use with `await using`.
 *
 * @example
 * ```typescript
 * // Traditional usage
 * const handle = adapter.tailStreaming('/path/to/file');
 * try {
 *   for await (const line of handle.lines) { console.log(line); }
 * } finally {
 *   handle.stop();
 * }
 *
 * // With await using (recommended)
 * await using handle = adapter.tailStreaming('/path/to/file');
 * for await (const line of handle.lines) { console.log(line); }
 * // Automatically stopped when scope exits
 * ```
 */
export interface TailHandle extends AsyncDisposable {
  /** Async iterator for new lines */
  readonly lines: AsyncIterable<string>;
  /** Stop tailing */
  stop(): void;
}

/**
 * Adapter interface for filesystem operations
 *
 * Used primarily for LFS progress tracking via GIT_LFS_PROGRESS.
 */
export interface FsAdapter {
  /**
   * Create a temporary file and return its path
   *
   * Calling `deleteFile` with the returned path should release everything this method
   * allocated (built-in adapters also remove the private directory holding the file).
   *
   * @param prefix - Optional prefix for the temp file name
   * @returns Path to the created temporary file
   */
  createTempFile(prefix?: string): Promise<string>;

  /**
   * Create a fresh, empty temporary directory and return its path
   *
   * Callers remove it with {@link FsAdapter.deleteDirectory}.
   *
   * @param prefix - Optional prefix for the temp directory name
   * @returns Path to the created temporary directory
   */
  createTempDirectory?(prefix?: string): Promise<string>;

  /**
   * Start tailing a file (watching for new lines)
   *
   * @param options - Tail options
   * @returns Promise that resolves when tailing stops
   */
  tail(options: TailOptions): Promise<void>;

  /**
   * Start tailing a file with streaming support
   *
   * @param filePath - Path to the file to tail
   * @param options - Optional tail options
   * @returns Handle to the tail operation
   */
  tailStreaming?(
    filePath: string,
    options?: { signal?: AbortSignal; pollInterval?: number },
  ): TailHandle;

  /**
   * Delete a file
   *
   * @param filePath - Path to the file to delete
   */
  deleteFile(filePath: string): Promise<void>;

  /**
   * Delete a directory recursively
   *
   * @param dirPath - Path to the directory to delete
   */
  deleteDirectory(dirPath: string): Promise<void>;

  /**
   * Check if a file or directory exists, following symbolic links
   *
   * @param filePath - Path to check
   * @returns Whether the file exists
   */
  exists(filePath: string): Promise<boolean>;

  /**
   * List the names of a directory's entries
   *
   * Used by the untrusted open functions (`openUntrustedRepo`, ...), which fail with
   * `CapabilityMissing` when the adapter does not provide it.
   *
   * @param dirPath - Path to the directory
   * @returns Entry names, or an empty array when the directory does not exist
   */
  readDirectory?(dirPath: string): Promise<string[]>;

  /**
   * Tell whether a path is a directory, following symbolic links, without reading it
   *
   * Used to tell a rooted path that is a file from a directory when an open cannot start Git in
   * it. Without it, such an open rejects with the spawn failure.
   *
   * @param path - Path to check
   * @returns `true` for a directory, `false` for anything else, including a missing path
   */
  isDirectory?(path: string): Promise<boolean>;

  /**
   * Read a file's contents
   *
   * @param filePath - Path to the file
   * @returns File contents as string
   */
  readFile?(filePath: string): Promise<string>;

  /**
   * Write contents to a file
   *
   * @param filePath - Path to the file
   * @param contents - Contents to write
   */
  writeFile?(filePath: string, contents: string): Promise<void>;
}

// =============================================================================
// Credential Bridge
// =============================================================================

/** One request from Git to a credential helper that type-git answers */
export type CredentialBridgeRequest = {
  /** Which of the runner's helpers Git ran (the number in its helper command) */
  slot: number;
  /** `get`, `store` or `erase` */
  action: string;
  /** The `key=value` lines Git wrote, without the terminating blank line */
  lines: string[];
};

/** A listening endpoint for one Git command */
export interface CredentialBridgeSession {
  /** Environment variables that tell the helper process where to connect */
  readonly env: Record<string, string>;
  /** Stop listening and remove the endpoint */
  close(): Promise<void>;
}

/**
 * Lets type-git answer Git's credential helper requests from JavaScript.
 *
 * `helperCommand(slot)` is a `credential.helper` value (starting with `!`) that runs a small
 * program. When Git runs it, the program connects to the session that `listen` opened (found
 * through the session's `env`), forwards Git's request and prints the answer back to Git.
 */
export interface CredentialBridgeAdapter {
  /** The `credential.helper` value for `slot` */
  helperCommand(slot: number): string;
  /** Open an endpoint; `answer` returns the `key=value` lines to print (none to pass) */
  listen(
    answer: (request: CredentialBridgeRequest) => Promise<string[]>,
  ): Promise<CredentialBridgeSession>;
}

// =============================================================================
// Adapter Factory
// =============================================================================

/**
 * Combined adapters for a runtime
 */
export interface RuntimeAdapters {
  exec: ExecAdapter;
  fs: FsAdapter;
  /** Needed for `credential.provider`, `password` and `token` */
  credential?: CredentialBridgeAdapter;
}

/**
 * Factory function type for creating runtime adapters
 */
export type AdapterFactory = () => RuntimeAdapters;
