import { oidHexPrefix } from './reflog.js';

const UINT_MAX = 0xffffffffn;
const STRTOUL_OCTAL = /^[ \t\n\v\f\r]*([+-]?)([0-7]+)/;
const NEW_STYLE_OBJECT = /^,(?:[0-9A-Fa-f]{40}|[0-9A-Fa-f]{64}),/;

/** C strtoul: leading isspace, an optional sign, then digits; null when no digit is read. */
function strtoul(
  word: string,
  longBits: 32 | 64,
): { value: bigint; rest: string; overflow: boolean } | null {
  const match = STRTOUL_OCTAL.exec(word);
  if (!match) {
    return null;
  }
  const max = (1n << BigInt(longBits)) - 1n;
  const magnitude = BigInt(`0o${match[2]}`);
  const overflow = magnitude > max;
  // A negated result wraps modulo ULONG_MAX + 1, as strtoul does.
  const value = overflow
    ? max
    : match[1] === '-' && magnitude !== 0n
      ? max + 1n - magnitude
      : magnitude;
  return { value, rest: word.slice(match[0].length), overflow };
}

/**
 * builtin/update-index.c:parse_new_style_cacheinfo: an octal mode that fits an unsigned int, a
 * comma, the full hex object ID of the repository hash (40 or 64 digits) and a comma. Which
 * length applies depends on the repository, so both are accepted here.
 */
function newStyle(word: string, longBits: 32 | 64): boolean {
  const mode = strtoul(word, longBits);
  return (
    mode !== null && !mode.overflow && mode.value <= UINT_MAX && NEW_STYLE_OBJECT.test(mode.rest)
  );
}

/** git-compat-util.h:strtoul_ui: no '-', the whole word, and a value that fits an unsigned int. */
function strtoulUi(word: string, longBits: 32 | 64): boolean {
  if (word.includes('-')) {
    return false;
  }
  const mode = strtoul(word, longBits);
  return mode !== null && !mode.overflow && mode.rest === '' && mode.value <= UINT_MAX;
}

/**
 * The --cacheinfo value and the argv words after it, as cacheinfo_callback reads them: one
 * <mode>,<object>,<path> word, or else the legacy form of three words (<mode> <object> <path>),
 * which needs two more words ("expects <mode>,<sha1>,<path>"), a mode for strtoul_ui and a word
 * whose leading digits are a hex object ID (get_oid_hex ignores what follows them). The path's
 * validity (verify_path, which core.protectNTFS and core.protectHFS change) and whether the index
 * accepts the entry are left to Git. The legacy words are written as operands.
 */
export function validUpdateIndexCacheinfo(value: unknown, longBits: 32 | 64 = 64): boolean {
  if (!Array.isArray(value) || typeof value[0] !== 'string') {
    return true;
  }
  const [word, ...rest] = value as unknown[];
  if (newStyle(word as string, longBits)) {
    return true;
  }
  const words = rest
    .slice(0, 2)
    .map((token) =>
      token !== null && typeof token === 'object' && 'operand' in token
        ? (token as { operand: unknown }).operand
        : token,
    );
  return (
    words.length === 2 &&
    words.every((item) => typeof item === 'string') &&
    strtoulUi(word as string, longBits) &&
    oidHexPrefix(words[0] as string)
  );
}
