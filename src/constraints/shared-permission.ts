import { type GitBooleanSource, gitBoolean } from './git-boolean.js';

const SHARED_NAMES = new Set(['umask', 'group', 'all', 'world', 'everybody']);
const C_SPACE = new Set([' ', '\t', '\n', '\v', '\f', '\r']);

/**
 * setup.c:git_config_perm as init --shared=<permissions> applies it while parsing options.
 * The names are matched exactly; text that strtol(base 8) consumes completely is a mode, stored
 * in an int: 0, 1 and 2 are the old names and any other mode must give the owner read and
 * write. Other text falls back to git_config_bool, which dies on a value it cannot read. An
 * empty value is strtol's 0 (umask). A bare --shared is group.
 *
 * The init() wrapper also takes `false` (no --shared) and a number, which it writes in octal.
 */
export function validSharedPermission(
  value: unknown,
  longBits: 32 | 64 = 64,
  booleanSource: GitBooleanSource = 'modern',
  booleanBinaryIntegers = true,
): boolean {
  if (value === undefined || typeof value === 'boolean') {
    return true;
  }
  if (typeof value === 'number') {
    return (
      Number.isSafeInteger(value) &&
      validSharedPermission(value.toString(8), longBits, booleanSource, booleanBinaryIntegers)
    );
  }
  if (typeof value !== 'string') {
    return false;
  }
  if (SHARED_NAMES.has(value) || value === '') {
    return true;
  }
  let index = 0;
  while (index < value.length && C_SPACE.has(value[index]!)) {
    index += 1;
  }
  const negative = value[index] === '-';
  if (value[index] === '+' || negative) {
    index += 1;
  }
  const start = index;
  while (index < value.length && value[index]! >= '0' && value[index]! <= '7') {
    index += 1;
  }
  if (index === start || index !== value.length) {
    // strtol consumed nothing, or stopped early: the value is read as a boolean.
    return gitBoolean(value, booleanSource, booleanBinaryIntegers) !== undefined;
  }
  const magnitude = BigInt(`0o${value.slice(start)}`);
  const maximum = (1n << BigInt(longBits - 1)) - 1n;
  // strtol saturates at LONG_MIN/LONG_MAX; the result is then stored in an int.
  const long = negative
    ? magnitude > maximum + 1n
      ? -(maximum + 1n)
      : -magnitude
    : magnitude > maximum
      ? maximum
      : magnitude;
  const mode = BigInt.asIntN(32, long);
  return mode === 0n || mode === 1n || mode === 2n || (mode & 0o600n) === 0o600n;
}
