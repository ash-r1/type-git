import { oidHexPrefix } from './reflog.js';

const UINT_MAX = 0xffffffffn;
const STRTOUL_OCTAL = /^[ \t\n\v\f\r]*([+-]?)([0-7]+)/;
const NEW_STYLE_OBJECT = /^,(?:[0-9A-Fa-f]{40}|[0-9A-Fa-f]{64}),/;
const DOT_GIT = /^\.git$/i;
const DOT_GITMODULES = /^\.gitmodules$/i;
const S_IFMT = 0o170000n;
const S_IFLNK = 0o120000n;

/**
 * The part of read-cache.c:verify_path that no setting changes, for an index entry: every
 * component is nonempty (no leading, doubled or trailing '/'), and none is '.', '..' or '.git' in
 * any case; for a symbolic link none is '.gitmodules' in any case either. core.protectNTFS (on by
 * default), core.protectHFS and the maximum name length refuse more names; those are left to Git.
 */
export function portableIndexPath(path: string, mode: bigint): boolean {
  const link = (mode & S_IFMT) === S_IFLNK;
  return path
    .split('/')
    .every(
      (component) =>
        component !== '' &&
        component !== '.' &&
        component !== '..' &&
        !DOT_GIT.test(component) &&
        !(link && DOT_GITMODULES.test(component)),
    );
}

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
function newStyle(word: string, longBits: 32 | 64): { mode: bigint; path: string } | null {
  const mode = strtoul(word, longBits);
  const object = mode === null ? null : NEW_STYLE_OBJECT.exec(mode.rest);
  return mode !== null && !mode.overflow && mode.value <= UINT_MAX && object
    ? { mode: mode.value, path: mode.rest.slice(object[0].length) }
    : null;
}

/** git-compat-util.h:strtoul_ui: no '-', the whole word, and a value that fits an unsigned int. */
function strtoulUi(word: string, longBits: 32 | 64): bigint | null {
  if (word.includes('-')) {
    return null;
  }
  const mode = strtoul(word, longBits);
  return mode !== null && !mode.overflow && mode.rest === '' && mode.value <= UINT_MAX
    ? mode.value
    : null;
}

/** Whether cacheinfo_callback reads the --cacheinfo value as the mode of the three-word form. */
export function cacheinfoThreeWords(value: string, longBits: 32 | 64 = 64): boolean {
  return newStyle(value, longBits) === null;
}

/**
 * The --cacheinfo value and the argv words after it, as cacheinfo_callback reads them: one
 * <mode>,<object>,<path> word, or else the legacy form of three words (<mode> <object> <path>),
 * which needs two more words ("expects <mode>,<sha1>,<path>"), a mode for strtoul_ui and a word
 * whose leading digits are a hex object ID (get_oid_hex ignores what follows them). In both forms
 * add_cacheinfo then checks the path with verify_path (portableIndexPath); whether the index
 * accepts the entry is left to Git. The legacy words are written as operands.
 */
export function validUpdateIndexCacheinfo(value: unknown, longBits: 32 | 64 = 64): boolean {
  if (!Array.isArray(value) || typeof value[0] !== 'string') {
    return true;
  }
  const [word, ...rest] = value as unknown[];
  const one = newStyle(word as string, longBits);
  if (one) {
    return portableIndexPath(one.path, one.mode);
  }
  const words = rest
    .slice(0, 2)
    .map((token) =>
      token !== null && typeof token === 'object' && 'operand' in token
        ? (token as { operand: unknown }).operand
        : token,
    );
  const mode = strtoulUi(word as string, longBits);
  return (
    words.length === 2 &&
    typeof words[0] === 'string' &&
    typeof words[1] === 'string' &&
    mode !== null &&
    oidHexPrefix(words[0]) &&
    portableIndexPath(words[1], mode)
  );
}
