import { spawn as spawnDetachedCleaner } from 'node:child_process';
import process from 'node:process';
import { readBytes } from '../../internal/bytes.js';
import { abortKillSignal, outputUntilAbortedExit } from '../../internal/kill-signal.js';
import { signalWithGroupDescendants } from '../../internal/process-tree.js';
import {
  type SpawnMark,
  spawnMark,
  windowsCleanerEnv,
  windowsDescendantStopArgs,
  windowsPowerShellPath,
} from '../../internal/windows-descendants.js';
import { readArgv, readProcessTable } from '../process-table.js';
import { spawnProgram, windowsChildEnv } from '../windows-program.js';
/**
 * Bun ExecAdapter implementation
 *
 * Uses Bun.spawn() for process execution with full streaming support.
 */

import type {
  ExecAdapter,
  SpawnHandle,
  SpawnOptions,
  SpawnResult,
  StreamHandler,
} from '../../core/adapters.js';
import type { Capabilities } from '../../core/types.js';

/**
 * The part of Bun's global API this adapter uses. Declared here, like the Deno adapter's `Deno`,
 * so that the Bun globals (`@types/bun`) stay out of the type check of the other sources.
 * `test/bun/bun-globals.ts` checks that Bun's own declarations satisfy it.
 */
export type BunExecGlobal = {
  readonly env: Record<string, string | undefined>;
  spawn(
    cmd: string[],
    options: {
      cwd?: string;
      env?: Record<string, string | undefined>;
      stdin?: 'ignore' | Blob;
      stdout: 'pipe';
      stderr: 'pipe';
      windowsHide?: boolean;
    },
  ): {
    readonly stdout: ReadableStream<Uint8Array>;
    readonly stderr: ReadableStream<Uint8Array>;
    readonly pid: number;
    readonly exited: Promise<number>;
    readonly exitCode: number | null;
    readonly signalCode: string | null;
    kill: (signal?: 'SIGTERM' | 'SIGKILL') => void;
  };
};
declare const Bun: BunExecGlobal;

/**
 * Signal the process and its descendants that are still in its process group (Git's remote
 * helpers, for example, which Git does not stop itself); see `internal/process-tree.ts`.
 */
function killCommand(
  proc: ReturnType<BunExecGlobal['spawn']>,
  signal: 'SIGTERM' | 'SIGKILL',
  spawnedAt: SpawnMark,
): void {
  if (process.platform === 'win32') {
    const running = proc.exitCode === null && proc.signalCode === null;
    proc.kill(signal);
    if (running) {
      stopWindowsDescendants(proc.pid, spawnedAt);
    }
    return;
  }
  signalWithGroupDescendants({
    pid: proc.pid,
    running: proc.exitCode === null && proc.signalCode === null,
    parentPid: process.pid,
    readTable: readProcessTable,
    argvOf: readArgv,
    signalChild: (): void => {
      proc.kill(signal);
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
  const systemRoot = process.env.SystemRoot ?? process.env.SYSTEMROOT;
  const powershell = windowsPowerShellPath(systemRoot);
  if (powershell === undefined) {
    return;
  }
  try {
    const cleaner = spawnDetachedCleaner(powershell, windowsDescendantStopArgs(pid, spawnedAt), {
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
): Record<string, string | undefined> {
  if (inheritEnv === false) {
    return env ?? {};
  }
  return env ? { ...Bun.env, ...env } : Bun.env;
}

/**
 * Create an async iterable from a ReadableStream. A caller that stops iterating before the end
 * cancels the stream and calls `onAbandon`, as Node destroys a stream it stops reading.
 */
async function* streamToAsyncIterable(
  stream: ReadableStream<Uint8Array>,
  onAbandon?: () => void,
): AsyncGenerator<string, void, unknown> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        yield line;
      }
    }

    // Yield remaining buffer if any
    if (buffer) {
      yield buffer;
    }
  } finally {
    if (!finished) {
      // A tee'd branch finishes cancelling only once the other branch is cancelled too.
      onAbandon?.();
      await reader.cancel().catch(() => undefined);
    }
    reader.releaseLock();
  }
}

/**
 * Read all data from a ReadableStream as a string
 */
async function readStream(
  stream: ReadableStream<Uint8Array>,
  onChunk?: (text: string) => void,
  abandon?: AbortSignal,
): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let result = '';
  // Stop reading, with the text read so far, once the caller abandons the stream.
  abandon?.addEventListener('abort', () => reader.cancel().catch(() => undefined), { once: true });

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      const text = decoder.decode(value, { stream: true });
      result += text;
      onChunk?.(text);
    }
    const tail = decoder.decode();
    result += tail;
    if (tail) {
      onChunk?.(tail);
    }
  } finally {
    reader.releaseLock();
  }

  return result;
}

/**
 * Options for {@link BunExecAdapter}.
 *
 * Only vetted `Bun.spawn` options are accepted; `stdio`, `cwd` and `env` are controlled per call
 * through {@link SpawnOptions}.
 */
export type BunExecAdapterOptions = {
  /**
   * Hide the console window that Windows would otherwise create for each spawned process
   * (Bun's `windowsHide`). It has no effect on other platforms.
   *
   * @default false (Bun's default)
   */
  windowsHide?: boolean | undefined;
};

export class BunExecAdapter implements ExecAdapter {
  private readonly windowsHide: boolean | undefined;

  /**
   * @param options - Vetted spawn options; see {@link BunExecAdapterOptions}.
   * @throws TypeError if `windowsHide` is present but not a boolean.
   */
  public constructor(options?: BunExecAdapterOptions) {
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
      runtime: 'bun',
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
    let aborted = false;
    // Output that arrives after the call has settled (a descendant still writing) is not reported.
    let settled = false;
    const onStdout = (text: string): void => {
      if (!settled) {
        handlers?.onStdout?.(text);
      }
    };
    const onStderr = (text: string): void => {
      if (!settled) {
        handlers?.onStderr?.(text);
      }
    };

    // Check if already aborted
    if (signal?.aborted) {
      return {
        stdout: binary ? new Uint8Array(0) : '',
        stderr: '',
        exitCode: -1,
        aborted: true,
      };
    }

    const childEnv = windowsChildEnv(resolveChildEnv(env, inheritEnv));
    const spawnedAt = spawnMark();
    const proc = Bun.spawn([spawnProgram(command, args, childEnv), ...args], {
      cwd,
      env: childEnv,
      stdout: 'pipe',
      stderr: 'pipe',
      ...(this.windowsHide === undefined ? {} : { windowsHide: this.windowsHide }),
      stdin:
        options.stdin === undefined
          ? 'ignore'
          : new Blob([
              typeof options.stdin === 'string' ? options.stdin : new Uint8Array(options.stdin),
            ]),
    });

    // Resolves on abort, also after the process has exited with a descendant holding the pipes.
    let markAborted: () => void = () => undefined;
    const abortSeen = new Promise<void>((resolve) => {
      markAborted = resolve;
    });

    // Handle abort signal
    const abortHandler = (): void => {
      aborted = true;
      markAborted();
      killCommand(proc, killSignal, spawnedAt);
    };

    if (signal) {
      signal.addEventListener('abort', abortHandler, { once: true });
    }

    try {
      // Stop waiting for output that a surviving descendant holds open after an abort.
      const output = (async (): Promise<[string | Uint8Array, string]> => {
        let out: string | Uint8Array = '';
        let err = '';

        if (binary) {
          [out, err] = await Promise.all([
            proc.stdout ? readBytes(proc.stdout) : Promise.resolve(new Uint8Array(0)),
            proc.stderr ? readStream(proc.stderr, onStderr) : Promise.resolve(''),
          ]);
        } else if (handlers?.onStdout || handlers?.onStderr) {
          // Stream processing mode
          const stdoutPromise = (async (): Promise<string> => {
            if (!proc.stdout) {
              return '';
            }
            const reader = proc.stdout.getReader();
            const decoder = new TextDecoder();
            let result = '';
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) {
                  break;
                }
                const text = decoder.decode(value, { stream: true });
                result += text;
                onStdout(text);
              }
              result += decoder.decode();
            } finally {
              reader.releaseLock();
            }
            return result;
          })();

          const stderrPromise = (async (): Promise<string> => {
            if (!proc.stderr) {
              return '';
            }
            const reader = proc.stderr.getReader();
            const decoder = new TextDecoder();
            let result = '';
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) {
                  break;
                }
                const text = decoder.decode(value, { stream: true });
                result += text;
                onStderr(text);
              }
              result += decoder.decode();
            } finally {
              reader.releaseLock();
            }
            return result;
          })();

          [out, err] = await Promise.all([stdoutPromise, stderrPromise]);
        } else {
          // Simple mode - read all at once
          [out, err] = await Promise.all([
            proc.stdout ? readStream(proc.stdout) : Promise.resolve(''),
            proc.stderr ? readStream(proc.stderr) : Promise.resolve(''),
          ]);
        }
        return [out, err];
      })();
      const [stdout, stderr] = await outputUntilAbortedExit(output, proc.exited, abortSeen, [
        binary ? new Uint8Array(0) : '',
        '',
      ] as [string | Uint8Array, string]);
      // Output read after this point is not part of the result, so do not report it either.
      settled = true;

      const exitCode = await proc.exited;

      return {
        stdout,
        stderr,
        // Bun reports 128 + the signal number; the adapter contract (and Node) say -1.
        exitCode: proc.signalCode ? -1 : exitCode,
        signal: proc.signalCode ?? undefined,
        aborted,
      };
    } finally {
      settled = true;
      signal?.removeEventListener('abort', abortHandler);
    }
  }

  public spawnStreaming(options: SpawnOptions): SpawnHandle {
    const { argv, env, inheritEnv, cwd, signal } = options;
    const killSignal = abortKillSignal(options.killSignal);

    const command = argv[0];
    if (command === undefined) {
      throw new Error('argv must not be empty');
    }
    const args = argv.slice(1);
    let aborted = false;

    const childEnv = windowsChildEnv(resolveChildEnv(env, inheritEnv));
    const spawnedAt = spawnMark();
    const proc = Bun.spawn([spawnProgram(command, args, childEnv), ...args], {
      cwd,
      env: childEnv,
      stdout: 'pipe',
      stderr: 'pipe',
      ...(this.windowsHide === undefined ? {} : { windowsHide: this.windowsHide }),
      stdin:
        options.stdin === undefined
          ? 'ignore'
          : new Blob([
              typeof options.stdin === 'string' ? options.stdin : new Uint8Array(options.stdin),
            ]),
    });

    const abortHandler = (): void => {
      aborted = true;
      killCommand(proc, killSignal, spawnedAt);
    };

    if (signal) {
      if (signal.aborted) {
        proc.kill(killSignal);
        aborted = true;
      } else {
        signal.addEventListener('abort', abortHandler, { once: true });
      }
    }

    // Clone streams for both iteration and collection
    const stdoutTee = proc.stdout?.tee();
    const stderrTee = proc.stderr?.tee();

    if (!(stdoutTee && stderrTee)) {
      throw new Error('Failed to create stdio streams');
    }

    const [stdout1, stdout2] = stdoutTee;
    const [stderr1, stderr2] = stderrTee;
    // A caller that stops iterating a stream cancels both of its branches, so the pipe closes as
    // in Node. (A generator that never started, returned before its first next(), cancels nothing.)
    const stdoutAbandoned = new AbortController();
    const stderrAbandoned = new AbortController();

    const waitPromise = (async (): Promise<SpawnResult> => {
      try {
        const [stdout, stderr, exitCode] = await Promise.all([
          readStream(stdout2, undefined, stdoutAbandoned.signal),
          readStream(stderr2, undefined, stderrAbandoned.signal),
          proc.exited,
        ]);

        return {
          stdout,
          stderr,
          exitCode: proc.signalCode ? -1 : exitCode,
          signal: proc.signalCode ?? undefined,
          aborted,
        };
      } finally {
        signal?.removeEventListener('abort', abortHandler);
      }
    })();

    return {
      stdout: streamToAsyncIterable(stdout1, () => stdoutAbandoned.abort()),
      stderr: streamToAsyncIterable(stderr1, () => stderrAbandoned.abort()),
      wait: (): Promise<SpawnResult> => waitPromise,
      kill: (sig?: 'SIGTERM' | 'SIGKILL'): void => {
        killCommand(proc, sig ?? 'SIGTERM', spawnedAt);
      },
      [Symbol.asyncDispose]: async (): Promise<void> => {
        if (proc.exitCode === null) {
          killCommand(proc, 'SIGTERM', spawnedAt);
        }
        await waitPromise.catch(() => {
          // Ignore errors during cleanup
        });
      },
    };
  }
}
