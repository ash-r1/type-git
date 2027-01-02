import { GitArgumentError } from '../core/types.js';

/**
 * `value` when it is an integer in the range of a C `int`. Git (and git-lfs, whose Go `int` is 32
 * bits on some builds) reads a numeric option into an int, and builds read a value outside that
 * range differently: a 64-bit `long` keeps the low 32 bits of 4294967297 (1) where a 32-bit one
 * saturates it, and newer Git refuses it. Such a value is refused before Git runs.
 */
export function checkedCInt(fn: string, key: string, value: number): number {
  if (!Number.isInteger(value) || value < -(2 ** 31) || value > 2 ** 31 - 1) {
    throw new GitArgumentError(
      `${fn}: ${key} must be an integer from -2147483648 to 2147483647; Git builds read ${String(value)} differently or refuse it`,
    );
  }
  return value;
}
