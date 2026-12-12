/**
 * The signal an adapter sends when the call's AbortSignal fires: `killSignal`, or `SIGTERM` when
 * it is unset. Any other value throws, since a signal such as `SIGSTOP` would leave the call
 * waiting forever and an unknown name would make the abort listener throw.
 */
export function abortKillSignal(killSignal: unknown): 'SIGTERM' | 'SIGKILL' {
  if (killSignal === undefined) {
    return 'SIGTERM';
  }
  if (killSignal !== 'SIGTERM' && killSignal !== 'SIGKILL') {
    throw new TypeError("killSignal must be 'SIGTERM' or 'SIGKILL'");
  }
  return killSignal;
}

/**
 * How long an adapter keeps reading output after an aborted process has exited. A descendant
 * that outlives the signal (Git's remote helper `git-remote-http`, for example) inherits the
 * output pipes and would otherwise hold the call open until it exits by itself.
 */
export const ABORTED_OUTPUT_GRACE_MS = 100;

const ABANDONED: unique symbol = Symbol('abandoned');

/**
 * Resolve with `output`, or with `fallback` when the process was aborted, has exited, and its
 * output has not ended within {@link ABORTED_OUTPUT_GRACE_MS}. Without an abort it waits for
 * `output` as before.
 */
export async function outputUntilAbortedExit<T>(
  output: Promise<T>,
  exited: Promise<unknown>,
  isAborted: () => boolean,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const abandoned = exited.then(
    () =>
      isAborted()
        ? new Promise<typeof ABANDONED>((resolve) => {
            timer = setTimeout(() => resolve(ABANDONED), ABORTED_OUTPUT_GRACE_MS);
          })
        : new Promise<never>(() => undefined),
    () => new Promise<never>(() => undefined),
  );
  try {
    const result = await Promise.race([output, abandoned]);
    if (result === ABANDONED) {
      output.catch(() => undefined);
      return fallback;
    }
    return result as T;
  } finally {
    clearTimeout(timer);
  }
}
