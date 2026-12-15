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
 * Resolve with `output`, or with `fallback` when the process has exited, the call was aborted
 * (before or after the exit), and its output has not ended within {@link ABORTED_OUTPUT_GRACE_MS}
 * of the later of the two. Without an abort it waits for `output` as before.
 */
export async function outputUntilAbortedExit<T>(
  output: Promise<T>,
  exited: Promise<unknown>,
  abortSeen: Promise<void>,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  const abandoned = Promise.all([exited, abortSeen]).then(
    () =>
      new Promise<typeof ABANDONED>((resolve) => {
        // The output may already have won the race; then no timer may outlive the call.
        if (!done) {
          timer = setTimeout(() => resolve(ABANDONED), ABORTED_OUTPUT_GRACE_MS);
        }
      }),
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
    done = true;
    clearTimeout(timer);
  }
}

/**
 * Resolve with `pending`, or with `fallback` when it has not settled within
 * {@link ABORTED_OUTPUT_GRACE_MS}. For work that an aborted call cannot cancel, such as a write
 * to standard input that a surviving descendant holds open without reading.
 */
export async function settleWithinAbortGrace<T>(pending: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ABORTED_OUTPUT_GRACE_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve with `pending`, or, once `abortSeen` resolves, with `fallback` when `pending` has not
 * settled within {@link ABORTED_OUTPUT_GRACE_MS} of the abort (or of the call, when the abort came
 * earlier). Without an abort it waits for `pending` as before.
 */
export function untilAbortGrace<T>(
  pending: Promise<T>,
  abortSeen: Promise<void>,
  fallback: T,
): Promise<T> {
  return Promise.race([pending, abortSeen.then(() => settleWithinAbortGrace(pending, fallback))]);
}
