import { joinBytes } from '../../internal/bytes.js';
import { ABORTED_OUTPUT_GRACE_MS, abortKillSignal } from '../../internal/kill-signal.js';
import { outputTooLarge } from '../../internal/output-limit.js';
import { signalWithGroupDescendants } from '../../internal/process-tree.js';
import {
  type SpawnMark,
  spawnMark,
  windowsCleanerEnv,
  windowsDescendantStopArgs,
  windowsPowerShellPath,
} from '../../internal/windows-descendants.js';
import { readArgv, readProcessTable } from '../process-table.js';
import { spawnProgram } from '../windows-program.js';
/**
 * Node.js ExecAdapter implementation
 */

import { constants as bufferConstants } from 'node:buffer';
import { type ChildProcess, spawn } from 'node:child_process';
import process from 'node:process';
import type {
  ExecAdapter,
  SpawnHandle,
  SpawnOptions,
  SpawnResult,
  StreamHandler,
} from '../../core/adapters.js';
import type { Capabilities } from '../../core/types.js';

/**
 * Error codes of a write to a child's standard input that the child closed before reading it all:
 * EPIPE on Unix, ENOTCONN on macOS (where a write that races the child's close can report it),
 * EOF on Windows.
 */
const EARLY_STDIN_CLOSE_CODES: ReadonlySet<string> = new Set(['EPIPE', 'ENOTCONN', 'EOF']);

function isEarlyStdinClose(code: string | undefined): boolean {
  return code !== undefined && EARLY_STDIN_CLOSE_CODES.has(code);
}

/**
 * Resolve the environment passed to the child process.
 *
 * When `inheritEnv` is `false`, only the explicitly provided `env` is used so the parent
 * process environment is not implicitly forwarded (environment variable traversal
 * prevention). Otherwise the parent environment is merged underneath `env`.
 */
function resolveChildEnv(
  env: Record<string, string> | undefined,
  inheritEnv: boolean | undefined,
): NodeJS.ProcessEnv {
  if (inheritEnv === false) {
    return env ?? {};
  }
  return env ? { ...process.env, ...env } : process.env;
}

/**
 * Signal the child and its descendants that are still in its process group (Git's remote helpers,
 * for example, which Git does not stop itself); see `internal/process-tree.ts`.
 */
function killCommand(
  child: ChildProcess,
  signal: 'SIGTERM' | 'SIGKILL',
  spawnedAt: SpawnMark,
): void {
  if (process.platform === 'win32') {
    const running = child.exitCode === null && child.signalCode === null;
    child.kill(signal);
    if (running && child.pid !== undefined) {
      stopWindowsDescendants(child.pid, spawnedAt);
    }
    return;
  }
  signalWithGroupDescendants({
    pid: child.pid,
    running: child.exitCode === null && child.signalCode === null,
    parentPid: process.pid,
    readTable: readProcessTable,
    argvOf: readArgv,
    signalChild: (): void => {
      child.kill(signal);
    },
    signalPid: (pid: number): void => {
      process.kill(pid, signal);
    },
  });
}

/**
 * Start Windows PowerShell, without waiting for it, to end the descendants of a process that was
 * just ended (see `internal/windows-descendants.ts`). Does nothing when it cannot be started.
 */
function stopWindowsDescendants(pid: number, spawnedAt: SpawnMark): void {
  const systemRoot = process.env.SystemRoot;
  const powershell = windowsPowerShellPath(systemRoot);
  if (powershell === undefined) {
    return;
  }
  try {
    const cleaner = spawn(powershell, windowsDescendantStopArgs(pid, spawnedAt), {
      env: windowsCleanerEnv(process.env, systemRoot),
      stdio: 'ignore',
      windowsHide: true,
      // Not detached: Windows PowerShell started without a console exits without running the
      // script. So the cleaner stays in the job object libuv puts children in, and a program
      // that exits right after the abort can end it before it is done.
    });
    cleaner.on('error', () => undefined);
    // The program may exit before it finishes; the cleaner then still runs by itself.
    cleaner.unref();
  } catch {
    // Only the process itself was ended, as before.
  }
}

/** A handle for a process that could not be started: no output, and wait() rejects. */
function failedHandle(error: unknown): SpawnHandle {
  const empty: AsyncIterable<string> = {
    async *[Symbol.asyncIterator]() {
      // No output.
    },
  };
  return {
    stdout: empty,
    stderr: empty,
    wait: () => Promise.reject(error),
    kill: () => undefined,
    [Symbol.asyncDispose]: async () => undefined,
  };
}

/**
 * Create an async iterable from a readable stream
 */
async function* streamToAsyncIterable(
  stream: NodeJS.ReadableStream,
): AsyncGenerator<string, void, unknown> {
  let buffer = '';

  try {
    for await (const chunk of stream) {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        yield line;
      }
    }
  } catch (error) {
    // An aborted handle destroys its streams (see spawnStreaming); end the iteration there.
    if ((error as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      throw error;
    }
  }

  // Yield remaining buffer if any
  if (buffer) {
    yield buffer;
  }
}

/**
 * Options for {@link NodeExecAdapter}.
 *
 * Only vetted `child_process.spawn` options are accepted. Options such as `shell` would let
 * Git arguments be reinterpreted by a shell, and `stdio`/`cwd`/`env` are controlled per call
 * through {@link SpawnOptions}, so they are deliberately not exposed here.
 */
export type NodeExecAdapterOptions = {
  /**
   * Hide the console window that Windows would otherwise create for each spawned process
   * (Node's `windowsHide`). It has no effect on other platforms.
   *
   * @default false (Node's default)
   */
  windowsHide?: boolean | undefined;
};

export class NodeExecAdapter implements ExecAdapter {
  private readonly windowsHide: boolean | undefined;

  /**
   * @param options - Vetted spawn options; see {@link NodeExecAdapterOptions}.
   * @throws TypeError if `windowsHide` is present but not a boolean.
   */
  public constructor(options?: NodeExecAdapterOptions) {
    const windowsHide = options?.windowsHide;
    if (windowsHide !== undefined && typeof windowsHide !== 'boolean') {
      throw new TypeError('windowsHide must be a boolean');
    }
    this.windowsHide = windowsHide;
  }

  public getCapabilities(): Capabilities {
    return {
      canSpawnProcess: true,
      canReadEnv: true,
      canWriteTemp: true,
      supportsAbortSignal: true,
      supportsKillSignal: true,
      runtime: 'node',
    };
  }

  public async spawn(options: SpawnOptions, handlers?: StreamHandler): Promise<SpawnResult> {
    return (await this.spawnResult(options, handlers, false)) as SpawnResult;
  }

  public async spawnBytes(
    options: SpawnOptions,
    handlers?: Pick<StreamHandler, 'onStderr'>,
  ): Promise<SpawnResult<Uint8Array>> {
    return (await this.spawnResult(options, handlers, true)) as SpawnResult<Uint8Array>;
  }

  /**
   * Run a process to completion and collect its output as text, or as bytes when `binary` is
   * true. Applies the configured `windowsHide` option.
   */
  private async spawnResult(
    options: SpawnOptions,
    handlers: StreamHandler | undefined,
    binary: boolean,
  ): Promise<SpawnResult<string | Uint8Array>> {
    const { argv, env, inheritEnv, cwd, signal } = options;
    const killSignal = abortKillSignal(options.killSignal);

    const command = argv[0];
    if (command === undefined) {
      throw new Error('argv must not be empty');
    }
    const args = argv.slice(1);
    if (signal?.aborted) {
      return Promise.resolve({
        stdout: binary ? new Uint8Array(0) : '',
        stderr: '',
        exitCode: -1,
        aborted: true,
      });
    }

    return new Promise((resolve, reject) => {
      const childEnv = resolveChildEnv(env, inheritEnv);
      const spawnedAt = spawnMark();
      const child = spawn(spawnProgram(command, args, childEnv), args, {
        cwd,
        env: childEnv,
        stdio: [options.stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
        ...(this.windowsHide === undefined ? {} : { windowsHide: this.windowsHide }),
      });

      if (!binary) {
        child.stdout?.setEncoding('utf8');
      }
      child.stderr?.setEncoding('utf8');
      let stdout = '';
      const stdoutChunks: Uint8Array[] = [];
      let stderr = '';
      let aborted = false;
      let overflowed = false;
      let stdinError: string | undefined;
      let exitSignal: string | undefined;

      // A descendant that survives the abort keeps the output pipes open, so 'close' would wait
      // for it; once the aborted process has exited, stop reading after a short grace period.
      let releaseTimer: NodeJS.Timeout | undefined;
      const releaseOutput = (): void => {
        if (
          (aborted || overflowed) &&
          releaseTimer === undefined &&
          (child.exitCode !== null || child.signalCode !== null)
        ) {
          releaseTimer = setTimeout(() => {
            child.stdout?.destroy();
            child.stderr?.destroy();
          }, ABORTED_OUTPUT_GRACE_MS);
          releaseTimer.unref();
        }
      };

      const abortHandler = (): void => {
        aborted = true;
        killCommand(child, killSignal, spawnedAt);
        // The process may already have exited, with a descendant still holding the pipes.
        releaseOutput();
      };

      if (signal) {
        if (signal.aborted) {
          child.kill(killSignal);
          aborted = true;
        } else {
          signal.addEventListener('abort', abortHandler, { once: true });
        }
      }

      child.stdout?.on('data', (chunk: string | Uint8Array) => {
        if (overflowed) {
          return;
        }
        if (typeof chunk === 'string') {
          if (stdout.length + chunk.length > bufferConstants.MAX_STRING_LENGTH) {
            // Appending would throw here, where no caller can catch it: stop Git and the reading.
            overflowed = true;
            // Signal first: a Git stopped by the closed pipe would leave its remote helpers.
            killCommand(child, killSignal, spawnedAt);
            child.stdout?.destroy();
            releaseOutput();
            return;
          }
          stdout += chunk;
          handlers?.onStdout?.(chunk);
        } else {
          stdoutChunks.push(chunk);
        }
      });

      child.stderr?.on('data', (chunk: string) => {
        const text = chunk;
        // Only stdout is limited: stderr past the longest string is cut, as Git's report is at
        // its start.
        stderr += text.slice(0, bufferConstants.MAX_STRING_LENGTH - stderr.length);
        handlers?.onStderr?.(text);
      });

      child.stdin?.on('error', (error: NodeJS.ErrnoException) => {
        // Early stdin closure reports EPIPE (or ENOTCONN on macOS) on Unix, or EOF on Windows.
        // Preserve the child process exit result in either case, and report it as stdinError.
        if (isEarlyStdinClose(error.code)) {
          stdinError = error.code;
        } else {
          reject(error);
        }
      });
      // An empty chunk still issues a write, which can fail with EPIPE once the child has exited.
      if (options.stdin === undefined || options.stdin.length === 0) {
        child.stdin?.end();
      } else {
        child.stdin?.end(options.stdin);
      }

      child.on('error', (error: Error) => {
        signal?.removeEventListener('abort', abortHandler);
        reject(error);
      });

      child.on('exit', releaseOutput);

      child.on('close', (code, sig) => {
        signal?.removeEventListener('abort', abortHandler);
        if (sig) {
          exitSignal = sig;
        }
        // A stdin 'error' event may not have been delivered yet when the child closes.
        const pending = child.stdin?.errored as NodeJS.ErrnoException | null | undefined;
        if (
          stdinError === undefined &&
          pending?.code !== undefined &&
          isEarlyStdinClose(pending.code)
        ) {
          stdinError = pending.code;
        }
        if (overflowed) {
          reject(outputTooLarge(bufferConstants.MAX_STRING_LENGTH, stderr));
          return;
        }
        resolve({
          stdout: binary ? joinBytes(stdoutChunks) : stdout,
          stderr,
          exitCode: code ?? -1,
          signal: exitSignal,
          aborted,
          ...(stdinError === undefined ? {} : { stdinError }),
        });
      });
    });
  }

  /**
   * Start a process and return a handle that streams its stdout lines. Applies the configured
   * `windowsHide` option.
   */
  public spawnStreaming(options: SpawnOptions): SpawnHandle {
    const { argv, env, inheritEnv, cwd, signal } = options;
    const killSignal = abortKillSignal(options.killSignal);

    const command = argv[0];
    if (command === undefined) {
      throw new Error('argv must not be empty');
    }
    const args = argv.slice(1);

    const childEnv = resolveChildEnv(env, inheritEnv);
    let program: string;
    try {
      program = spawnProgram(command, args, childEnv);
    } catch (error) {
      // As for a program the spawn itself cannot find: the handle's wait() rejects.
      return failedHandle(error);
    }
    const spawnedAt = spawnMark();
    const child = spawn(program, args, {
      cwd,
      env: childEnv,
      stdio: [options.stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      ...(this.windowsHide === undefined ? {} : { windowsHide: this.windowsHide }),
    });

    let aborted = false;
    let overflowed = false;
    let stdinError: string | undefined;
    let exitSignal: string | undefined;

    // A descendant that survives the abort keeps the output pipes open, so 'close' would wait
    // for it; once the aborted process has exited, stop reading after a short grace period.
    let releaseTimer: NodeJS.Timeout | undefined;
    const releaseOutput = (): void => {
      if (
        aborted &&
        releaseTimer === undefined &&
        (child.exitCode !== null || child.signalCode !== null)
      ) {
        releaseTimer = setTimeout(() => {
          child.stdout?.destroy();
          child.stderr?.destroy();
        }, ABORTED_OUTPUT_GRACE_MS);
        releaseTimer.unref();
      }
    };

    const abortHandler = (): void => {
      aborted = true;
      killCommand(child, killSignal, spawnedAt);
      // The process may already have exited, with a descendant still holding the pipes.
      releaseOutput();
    };

    if (signal) {
      if (signal.aborted) {
        child.kill(killSignal);
        aborted = true;
      } else {
        signal.addEventListener('abort', abortHandler, { once: true });
      }
    }

    const waitPromise = new Promise<SpawnResult>((resolve, reject) => {
      child.stdout?.setEncoding('utf8');
      child.stderr?.setEncoding('utf8');
      let stdout = '';
      let stderr = '';

      child.stdout?.on('data', (chunk: string) => {
        if (overflowed) {
          return;
        }
        if (stdout.length + chunk.length > bufferConstants.MAX_STRING_LENGTH) {
          // The lines keep streaming; only the collected result of wait() would not fit.
          overflowed = true;
          stdout = '';
          return;
        }
        stdout += chunk;
      });

      child.stderr?.on('data', (chunk: string) => {
        // Cut as in spawn(), so that the handler cannot throw.
        stderr += chunk.slice(0, bufferConstants.MAX_STRING_LENGTH - stderr.length);
      });

      child.stdin?.on('error', (error: NodeJS.ErrnoException) => {
        // Early stdin closure reports EPIPE (or ENOTCONN on macOS) on Unix, or EOF on Windows.
        // Preserve the child process exit result in either case, and report it as stdinError.
        if (isEarlyStdinClose(error.code)) {
          stdinError = error.code;
        } else {
          reject(error);
        }
      });
      // An empty chunk still issues a write, which can fail with EPIPE once the child has exited.
      if (options.stdin === undefined || options.stdin.length === 0) {
        child.stdin?.end();
      } else {
        child.stdin?.end(options.stdin);
      }

      child.on('error', (error: Error) => {
        signal?.removeEventListener('abort', abortHandler);
        reject(error);
      });

      child.on('exit', releaseOutput);

      child.on('close', (code, sig) => {
        signal?.removeEventListener('abort', abortHandler);
        if (sig) {
          exitSignal = sig;
        }
        // A stdin 'error' event may not have been delivered yet when the child closes.
        const pending = child.stdin?.errored as NodeJS.ErrnoException | null | undefined;
        if (
          stdinError === undefined &&
          pending?.code !== undefined &&
          isEarlyStdinClose(pending.code)
        ) {
          stdinError = pending.code;
        }
        resolve({
          stdout,
          stderr,
          exitCode: code ?? -1,
          signal: exitSignal,
          aborted,
          ...(stdinError === undefined ? {} : { stdinError }),
        });
      });
    });

    const stdoutStream = child.stdout;
    const stderrStream = child.stderr;

    if (!(stdoutStream && stderrStream)) {
      throw new Error('Failed to create stdio streams');
    }

    return {
      stdout: streamToAsyncIterable(stdoutStream),
      stderr: streamToAsyncIterable(stderrStream),
      // Rejected only when asked for, so a caller that only reads the lines is not affected.
      wait: (): Promise<SpawnResult> =>
        waitPromise.then((result) => {
          if (overflowed) {
            throw outputTooLarge(bufferConstants.MAX_STRING_LENGTH, result.stderr);
          }
          return result;
        }),
      kill: (sig?: 'SIGTERM' | 'SIGKILL'): void => {
        killCommand(child, sig ?? 'SIGTERM', spawnedAt);
      },
      [Symbol.asyncDispose]: async (): Promise<void> => {
        if (child.exitCode === null) {
          killCommand(child, 'SIGTERM', spawnedAt);
        }
        await waitPromise.catch(() => {
          // Ignore errors during cleanup
        });
      },
    };
  }
}
