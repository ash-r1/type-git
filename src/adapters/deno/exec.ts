import { readBytes } from '../../internal/bytes.js';
import {
  abortKillSignal,
  outputUntilAbortedExit,
  settleWithinAbortGrace,
  untilAbortGrace,
} from '../../internal/kill-signal.js';
import { outputTooLarge, V8_MAX_STRING_LENGTH } from '../../internal/output-limit.js';
/**
 * Deno ExecAdapter implementation
 *
 * Uses Deno.Command API for process execution.
 * Requires --allow-run permission.
 */

import type {
  ExecAdapter,
  SpawnHandle,
  SpawnOptions,
  SpawnResult,
  StreamHandler,
} from '../../core/adapters.js';
import type { Capabilities } from '../../core/types.js';
import {
  PROCESS_TABLE_TIMEOUT_MS,
  type ProcessEntry,
  PS_TABLE_ARGS,
  parsePsTable,
  signalWithGroupDescendants,
} from '../../internal/process-tree.js';
import {
  type SpawnMark,
  spawnMark,
  windowsDescendantStopArgs,
  windowsPowerShellModulePath,
  windowsPowerShellPath,
} from '../../internal/windows-descendants.js';

// Deno global type declarations
declare const Deno: {
  Command: new (
    cmd: string,
    options?: {
      args?: string[];
      cwd?: string;
      env?: Record<string, string>;
      clearEnv?: boolean;
      stdin?: 'piped' | 'inherit' | 'null';
      stdout?: 'piped' | 'inherit' | 'null';
      stderr?: 'piped' | 'inherit' | 'null';
      signal?: AbortSignal;
    },
  ) => {
    spawn(): {
      pid: number;
      stdin: WritableStream<Uint8Array> | null;
      stdout: ReadableStream<Uint8Array> | null;
      stderr: ReadableStream<Uint8Array> | null;
      status: Promise<{ success: boolean; code: number; signal: string | null }>;
      kill(signal?: string): void;
      ref(): void;
      unref(): void;
      output(): Promise<{ success: boolean; stdout: Uint8Array }>;
    };
    output(): Promise<{
      success: boolean;
      code: number;
      signal: string | null;
      stdout: Uint8Array;
      stderr: Uint8Array;
    }>;
  };
  env: {
    toObject(): Record<string, string>;
    get(key: string): string | undefined;
  };
  readonly pid: number;
  readonly build: { readonly os: string };
  readonly permissions: {
    querySync(descriptor: { name: 'run'; command?: string } | { name: 'env'; variable?: string }): {
      state: 'granted' | 'denied' | 'prompt';
    };
  };
  kill(pid: number, signal: string): void;
};

/**
 * Read the process table with `/bin/ps` (see `internal/process-tree.ts`), or resolve undefined when
 * the permission it needs has not been granted (querying a permission never prompts, while using
 * one that was not granted could), when `ps` fails, or when it has not finished within
 * {@link PROCESS_TABLE_TIMEOUT_MS} (it is then killed). Signalling another process and running
 * `ps` both need `--allow-run` without a program list. Linux `/proc` is not read: Deno 2.9 refuses
 * it unless the program runs with `-A`. Windows: undefined, so only Git is signalled there.
 */
async function readDenoProcessTable(): Promise<readonly ProcessEntry[] | undefined> {
  if (
    Deno.build.os === 'windows' ||
    Deno.permissions.querySync({ name: 'run' }).state !== 'granted'
  ) {
    return undefined;
  }
  const ps = new Deno.Command('/bin/ps', {
    args: [...PS_TABLE_ARGS],
    stdin: 'null',
    stdout: 'piped',
    stderr: 'null',
  }).spawn();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<undefined>((resolve) => {
    timer = setTimeout((): void => {
      try {
        ps.kill('SIGKILL');
      } catch {
        // It has just exited.
      }
      resolve(undefined);
    }, PROCESS_TABLE_TIMEOUT_MS);
  });
  const read = ps
    .output()
    .then((result) =>
      result.success ? parsePsTable(new TextDecoder().decode(result.stdout)) : undefined,
    );
  try {
    return await Promise.race([read, timedOut]);
  } finally {
    clearTimeout(timer);
    // A ps that outlives the timeout must neither keep the program alive nor reject unhandled.
    ps.unref();
    read.catch(() => undefined);
  }
}

/**
 * Start Windows PowerShell, without waiting for it, to end the descendants of a process that was
 * just ended (see `internal/windows-descendants.ts`). Needs `--allow-run` without a program list
 * and read access to the `SystemRoot` variable, both checked with `querySync` (which never
 * prompts); does nothing without them or when PowerShell cannot be started.
 */
function stopWindowsDescendants(pid: number, spawnedAt: SpawnMark): void {
  try {
    if (
      Deno.permissions.querySync({ name: 'run' }).state !== 'granted' ||
      Deno.permissions.querySync({ name: 'env', variable: 'SystemRoot' }).state !== 'granted'
    ) {
      return;
    }
    const systemRoot = Deno.env.get('SystemRoot');
    const powershell = windowsPowerShellPath(systemRoot);
    const modulePath = windowsPowerShellModulePath(systemRoot);
    if (powershell === undefined || modulePath === undefined) {
      return;
    }
    const cleaner = new Deno.Command(powershell, {
      args: windowsDescendantStopArgs(pid, spawnedAt),
      env: { PSModulePath: modulePath },
      // Not detached: Windows PowerShell started without a console exits without running it.
      stdin: 'null',
      stdout: 'null',
      stderr: 'null',
    }).spawn();
    cleaner.status.catch(() => undefined);
    // The program may exit before it finishes; the cleaner then still runs by itself.
    cleaner.unref();
  } catch {
    // Only the process itself was ended, as before.
  }
}

/** {@link killCommand} catches its own failures; this keeps a fire-and-forget call quiet. */
function ignoreKillFailure(): void {
  // Nothing to do.
}

/**
 * Signal the child and its descendants that are still in its process group (Git's remote helpers,
 * for example, which Git does not stop itself); see `internal/process-tree.ts`. Deno can only run
 * `ps` asynchronously, so the child is signalled once the table has been read (or the read has
 * failed or timed out). `isRunning` says whether Deno has not yet reported the child's exit.
 */
async function killCommand(
  child: { pid: number; kill(sig?: string): void },
  isRunning: () => boolean,
  signal: 'SIGTERM' | 'SIGKILL',
  spawnedAt: SpawnMark,
): Promise<void> {
  if (Deno.build.os === 'windows') {
    const running = isRunning();
    try {
      child.kill(signal);
    } catch {
      // Process may have already exited
    }
    if (running) {
      stopWindowsDescendants(child.pid, spawnedAt);
    }
    return;
  }
  let table: readonly ProcessEntry[] | undefined;
  if (isRunning()) {
    try {
      table = await readDenoProcessTable();
    } catch {
      // Signal only the child, as before.
    }
  }
  signalWithGroupDescendants({
    pid: child.pid,
    // The table was read while the child was running. If it has exited during the read, its
    // descendants may have exited too and their pids been reused, so none of them is signalled.
    running: table !== undefined && isRunning(),
    parentPid: Deno.pid,
    readTable: () => table,
    signalChild: (): void => {
      try {
        child.kill(signal);
      } catch {
        // Process may have already exited
      }
    },
    signalPid: (pid: number): void => Deno.kill(pid, signal),
  });
}

/**
 * Resolve the environment options passed to `Deno.Command`.
 *
 * Deno merges the provided `env` on top of the parent environment unless `clearEnv` is
 * set. When `inheritEnv` is `false`, `clearEnv: true` is used so only the explicitly
 * provided `env` reaches the child (environment variable traversal prevention).
 * Otherwise the parent environment is merged underneath `env`.
 */
function resolveChildEnvOptions(
  env: Record<string, string> | undefined,
  inheritEnv: boolean | undefined,
): { env?: Record<string, string>; clearEnv?: boolean } {
  if (inheritEnv === false) {
    return { env: env ?? {}, clearEnv: true };
  }
  return { env: env ? { ...Deno.env.toObject(), ...env } : undefined };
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

/** Text stdout passed the longest string V8 can build; the reading stopped. */
class OutputOverflow extends Error {}

/** Whether appending `text` to `result` stays within the longest string V8 can build. */
function fits(result: string, text: string): boolean {
  return result.length + text.length <= V8_MAX_STRING_LENGTH;
}

/**
 * Read all data from a ReadableStream as a string, up to the longest string V8 can build. Past
 * it, `limit: 'throw'` stops the reading and throws {@link OutputOverflow}, `'drop'` reads and
 * discards the rest and returns `undefined`, and `'truncate'` reads the rest and returns the text
 * that fitted. `onChunk` sees every chunk in each mode. Once `abandon` aborts, the reading stops
 * with the text read so far.
 */
async function readStream(
  stream: ReadableStream<Uint8Array>,
  onChunk?: (text: string) => void,
  limit?: 'throw' | 'truncate',
  abandon?: AbortSignal,
): Promise<string>;
async function readStream(
  stream: ReadableStream<Uint8Array>,
  onChunk: ((text: string) => void) | undefined,
  limit: 'drop',
  abandon?: AbortSignal,
): Promise<string | undefined>;
async function readStream(
  stream: ReadableStream<Uint8Array>,
  onChunk?: (text: string) => void,
  limit: 'throw' | 'drop' | 'truncate' = 'throw',
  abandon?: AbortSignal,
): Promise<string | undefined> {
  const reader = stream.getReader();
  // Stop reading, with the text read so far, once the caller abandons the stream.
  abandon?.addEventListener('abort', () => reader.cancel().catch(() => undefined), { once: true });
  const decoder = new TextDecoder();
  let result = '';
  let overflowed = false;
  const append = (text: string): void => {
    if (overflowed) {
      return;
    }
    if (!fits(result, text)) {
      // Git blocks on the full pipe until the caller has signalled it and its descendants.
      if (limit === 'throw') {
        throw new OutputOverflow();
      }
      overflowed = true;
      return;
    }
    result += text;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      const text = decoder.decode(value, { stream: true });
      append(text);
      onChunk?.(text);
    }
    const tail = decoder.decode();
    append(tail);
    if (tail) {
      onChunk?.(tail);
    }
  } finally {
    reader.releaseLock();
  }

  return overflowed && limit === 'drop' ? undefined : result;
}

/** Outcome of writing standard input: an error to rethrow, or the early-close error name. */
type StdinOutcome = { error?: unknown; brokenPipe?: string };

async function writeStdin(
  stream: WritableStream<Uint8Array> | null,
  input: string | Uint8Array | undefined,
): Promise<StdinOutcome> {
  if (!stream || input === undefined) {
    return {};
  }
  const writer = stream.getWriter();
  try {
    // Skip an empty write: it can fail with BrokenPipe once the child has exited.
    if (input.length > 0) {
      await writer.write(typeof input === 'string' ? new TextEncoder().encode(input) : input);
    }
    await writer.close();
  } catch (error) {
    // Preserve the exit result when the child closes its input early, and report it.
    if (error instanceof Error && error.name === 'BrokenPipe') {
      return { brokenPipe: error.name };
    }
    return { error };
  } finally {
    writer.releaseLock();
  }
  return {};
}

export class DenoExecAdapter implements ExecAdapter {
  public getCapabilities(): Capabilities {
    return {
      canSpawnProcess: true,
      canReadEnv: true,
      canWriteTemp: true,
      supportsAbortSignal: true,
      supportsKillSignal: true,
      runtime: 'deno',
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

    const cmd = new Deno.Command(command, {
      args,
      cwd,
      ...resolveChildEnvOptions(env, inheritEnv),
      stdin: options.stdin === undefined ? 'null' : 'piped',
      stdout: 'piped',
      stderr: 'piped',
    });

    // Resolves on abort; a pending write to standard input is abandoned shortly after it.
    let markAborted: () => void = () => undefined;
    const abortSeen = new Promise<void>((resolve) => {
      markAborted = resolve;
    });
    const spawnedAt = spawnMark();
    const child = cmd.spawn();
    // Cleared once Deno reports the exit (which can come a moment after the reap); the check that
    // the listed process is this program's child guards that moment.
    let running = true;
    const markReaped = (): void => {
      running = false;
    };
    child.status.then(markReaped, markReaped);
    const isRunning = (): boolean => running;
    const stdinPromise = writeStdin(
      options.stdin === undefined ? null : child.stdin,
      options.stdin,
    );

    // Handle abort signal
    const abortHandler = (): void => {
      aborted = true;
      markAborted();
      killCommand(child, isRunning, killSignal, spawnedAt).catch(ignoreKillFailure);
    };

    if (signal) {
      signal.addEventListener('abort', abortHandler, { once: true });
    }

    try {
      // Only stdout is limited: stderr past the longest string is cut, as Git's report is at
      // its start.
      const stderrText = child.stderr
        ? readStream(child.stderr, onStderr, 'truncate')
        : Promise.resolve('');
      // Stop waiting for output that a surviving descendant holds open after an abort.
      const output = (async (): Promise<[string | Uint8Array, string]> => {
        let out: string | Uint8Array = '';
        let err = '';

        if (binary) {
          [out, err] = await Promise.all([
            child.stdout ? readBytes(child.stdout) : Promise.resolve(new Uint8Array(0)),
            stderrText,
          ]);
        } else if (handlers?.onStdout || handlers?.onStderr) {
          // Stream processing mode
          const stdoutPromise = (async (): Promise<string> => {
            if (!child.stdout) {
              return '';
            }
            const reader = child.stdout.getReader();
            const decoder = new TextDecoder();
            let result = '';
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) {
                  break;
                }
                const text = decoder.decode(value, { stream: true });
                if (!fits(result, text)) {
                  throw new OutputOverflow();
                }
                result += text;
                onStdout(text);
              }
              const tail = decoder.decode();
              if (!fits(result, tail)) {
                throw new OutputOverflow();
              }
              result += tail;
            } finally {
              reader.releaseLock();
            }
            return result;
          })();

          [out, err] = await Promise.all([stdoutPromise, stderrText]);
        } else {
          // Simple mode - read all at once
          [out, err] = await Promise.all([
            child.stdout ? readStream(child.stdout) : Promise.resolve(''),
            stderrText,
          ]);
        }
        return [out, err];
      })();
      let collected: [string | Uint8Array, string];
      try {
        collected = await outputUntilAbortedExit(output, child.status, abortSeen, [
          binary ? new Uint8Array(0) : '',
          '',
        ] as [string | Uint8Array, string]);
      } catch (error) {
        if (!(error instanceof OutputOverflow)) {
          throw error;
        }
        // Appending would throw "Invalid string length", and Git would block on the full pipe.
        // Signal first: a Git stopped by the closed pipe would leave its remote helpers.
        await killCommand(child, isRunning, killSignal, spawnedAt);
        await child.stdout?.cancel().catch(() => undefined);
        await child.status;
        throw outputTooLarge(V8_MAX_STRING_LENGTH, await settleWithinAbortGrace(stderrText, ''));
      }
      const [stdout, stderr] = collected;
      // Output read after this point is not part of the result, so do not report it either.
      settled = true;

      const status = await child.status;
      // A descendant that survives the abort can hold standard input open without reading it, so
      // a pending write would never finish; an aborted call stops waiting for it.
      const stdinOutcome = await untilAbortGrace(stdinPromise, abortSeen, {});
      if (stdinOutcome.error) {
        throw stdinOutcome.error;
      }

      return {
        stdout,
        stderr,
        // Deno reports 128 + the signal number; the adapter contract (and Node) say -1.
        exitCode: status.signal ? -1 : status.code,
        signal: status.signal ?? undefined,
        aborted,
        ...(stdinOutcome.brokenPipe ? { stdinError: stdinOutcome.brokenPipe } : {}),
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

    const cmd = new Deno.Command(command, {
      args,
      cwd,
      ...resolveChildEnvOptions(env, inheritEnv),
      stdin: options.stdin === undefined ? 'null' : 'piped',
      stdout: 'piped',
      stderr: 'piped',
    });

    // Resolves on abort; a pending write to standard input is abandoned shortly after it.
    let markAborted: () => void = () => undefined;
    const abortSeen = new Promise<void>((resolve) => {
      markAborted = resolve;
    });
    const spawnedAt = spawnMark();
    const child = cmd.spawn();
    // Cleared once Deno reports the exit (which can come a moment after the reap); the check that
    // the listed process is this program's child guards that moment.
    let running = true;
    const markReaped = (): void => {
      running = false;
    };
    child.status.then(markReaped, markReaped);
    const isRunning = (): boolean => running;
    const stdinPromise = writeStdin(
      options.stdin === undefined ? null : child.stdin,
      options.stdin,
    );

    const abortHandler = (): void => {
      aborted = true;
      markAborted();
      killCommand(child, isRunning, killSignal, spawnedAt).catch(ignoreKillFailure);
    };

    if (signal) {
      if (signal.aborted) {
        try {
          child.kill(killSignal);
        } catch {
          // Ignore
        }
        aborted = true;
        markAborted();
      } else {
        signal.addEventListener('abort', abortHandler, { once: true });
      }
    }

    // Clone streams for both iteration and collection
    const stdoutTee = child.stdout?.tee();
    const stderrTee = child.stderr?.tee();

    if (!(stdoutTee && stderrTee)) {
      throw new Error('Failed to create stdio streams');
    }

    const [stdout1, stdout2] = stdoutTee;
    const [stderr1, stderr2] = stderrTee;
    // A caller that stops iterating a stream cancels both of its branches, so the pipe closes as
    // in Node. (A generator that never started, returned before its first next(), cancels nothing.)
    const stdoutAbandoned = new AbortController();
    const stderrAbandoned = new AbortController();

    // Track whether process has exited (Deno doesn't have synchronous exitCode)
    let exited = false;
    // Set when stdout did not fit in a string: wait() then rejects.
    let overflowStderr: string | undefined;

    const waitPromise = (async (): Promise<SpawnResult> => {
      try {
        const [collected, stderr, status] = await Promise.all([
          // The lines keep streaming; only the collected result of wait() may not fit.
          readStream(stdout2, undefined, 'drop', stdoutAbandoned.signal),
          readStream(stderr2, undefined, 'truncate', stderrAbandoned.signal),
          child.status,
        ]);
        if (collected === undefined) {
          overflowStderr = stderr;
        }
        const stdout = collected ?? '';

        // As in spawn(): an aborted call does not wait for a write that a descendant blocks.
        const stdinOutcome = await untilAbortGrace(stdinPromise, abortSeen, {});
        if (stdinOutcome.error) {
          throw stdinOutcome.error;
        }
        exited = true;
        return {
          stdout,
          stderr,
          exitCode: status.signal ? -1 : status.code,
          signal: status.signal ?? undefined,
          aborted,
          ...(stdinOutcome.brokenPipe ? { stdinError: stdinOutcome.brokenPipe } : {}),
        };
      } finally {
        signal?.removeEventListener('abort', abortHandler);
      }
    })();

    return {
      stdout: streamToAsyncIterable(stdout1, () => stdoutAbandoned.abort()),
      stderr: streamToAsyncIterable(stderr1, () => stderrAbandoned.abort()),
      // Rejected only when asked for, so a caller that only reads the lines is not affected.
      wait: (): Promise<SpawnResult> =>
        waitPromise.then((result) => {
          if (overflowStderr !== undefined) {
            throw outputTooLarge(V8_MAX_STRING_LENGTH, overflowStderr);
          }
          return result;
        }),
      kill: (sig?: 'SIGTERM' | 'SIGKILL'): void => {
        if (exited) {
          return;
        }
        killCommand(child, isRunning, sig ?? 'SIGTERM', spawnedAt).catch(ignoreKillFailure);
      },
      [Symbol.asyncDispose]: async (): Promise<void> => {
        if (!exited) {
          await killCommand(child, isRunning, 'SIGTERM', spawnedAt);
        }
        await waitPromise.catch(() => {
          // Ignore errors during cleanup
        });
      },
    };
  }
}
