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
