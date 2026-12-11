import { validRefnameFormat } from './refname.js';

/**
 * Name checks of `git symbolic-ref <name> <ref>` that every repository makes.
 *
 * refs_update_symref goes through transaction_refname_valid (Git 2.55.0 refs.c), which refuses the
 * pseudorefs FETCH_HEAD and MERGE_HEAD and any name that fails refname_is_safe. That check is
 * weaker than check_refname_format: under refs/ the rest must be nonempty, must not start or end
 * with '/', and must be unchanged by normalize_path_copy (no empty, '.' or '..' component); any
 * other name must consist of ASCII capital letters and underscores. A backslash is a directory
 * separator only on Windows, where Git refuses such a name itself.
 */
export function validSymbolicRefUpdateName(name: string): boolean {
  if (name === 'FETCH_HEAD' || name === 'MERGE_HEAD') {
    return false;
  }
  if (name.startsWith('refs/')) {
    const rest = name.slice(5);
    return rest.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
  }
  return /^[A-Z_]+$/.test(name);
}

/**
 * Whether `git show-ref --verify` can read this name in some repository: cmd_show_ref__verify
 * reads only a name under refs/ or one that passes refname_is_safe (ASCII capitals and
 * underscores), and refs_read_ref finds nothing for a name that fails check_refname_format with
 * REFNAME_ALLOW_ONELEVEL.
 */
export function validShowRefVerifyName(name: string): boolean {
  return (name.startsWith('refs/') || /^[A-Z_]+$/.test(name)) && validRefnameFormat(name, true);
}

/** A strtoul number: leading whitespace, an optional sign, then digits. */
const STRTOUL_DIGITS = /^[ \t\n\v\f\r]*([+-]?)([0-9]+)$/;

/** How the --verify count of rev-parse is checked (builtin/rev-parse.c:cmd_rev_parse). */
export type RevParseVerifyMode = 'one' | 'default' | 'at-most-one';

/**
 * The parent shorthand try_parent_shorthands (builtin/rev-parse.c) takes a word for: the first
 * "^!" when it ends the word, else the first "^@" when it ends the word, else the first "^-" when
 * nothing or a strtoul number (leading whitespace and a sign allowed) follows it whose low 32
 * bits, read as an int, are positive (any other number never picks a parent).
 */
export function revParseParentMark(word: string): '!' | '@' | '-' | undefined {
  for (const mark of ['!', '@'] as const) {
    const index = word.indexOf(`^${mark}`);
    if (index >= 0) {
      return index + 2 === word.length ? mark : undefined;
    }
  }
  const index = word.indexOf('^-');
  if (index < 0) {
    return undefined;
  }
  const rest = word.slice(index + 2);
  if (rest === '') {
    return '-';
  }
  const number = STRTOUL_DIGITS.exec(rest);
  if (number === null) {
    return undefined;
  }
  // Git keeps strtoul's unsigned long in an int and compares it with an unsigned parent count, so
  // only a value whose low 32 bits are a positive int can ever pick a parent.
  const max = (1n << 64n) - 1n;
  let value = BigInt(number[2] as string);
  if (value > max) {
    value = max;
  } else if (number[1] === '-') {
    value = (max + 1n - value) & max;
  }
  const low = value & 0xffffffffn;
  return low >= 1n && low <= 0x7fffffffn ? '-' : undefined;
}

/** Whether try_difference (builtin/rev-parse.c) tries a word as a range: any "..", except "..". */
export function revParseRangeWord(word: string): boolean {
  return word.includes('..') && word !== '..';
}

/**
 * rev-parse --verify counts the plain revisions after it (builtin/rev-parse.c:cmd_rev_parse).
 * A word that try_difference or try_parent_shorthands takes (revParseRangeWord,
 * revParseParentMark) is first tried as a range or parent shorthand: when its ends resolve it is
 * shown, never counted, and clears --default; otherwise the whole word must resolve as one object
 * and is counted, which only a word with ":" or "{", or one whose leading "^" is stripped ("^@"
 * names HEAD), can do (a refname cannot hold "..", "^" or ":"). A lone "^" looks up the empty name and never resolves. So more than one plain word always
 * fails; without a default (mode "one"), or with a default and a shorthand that can only be a
 * range (mode "default"), exactly one plain word is needed unless a word with ":" or "{" may
 * count, which is left to Git. A word whose only shorthand is a final "^@" shows nothing for a
 * root commit and then keeps the default, so it does not decide mode "default". Mode
 * "at-most-one" checks only the upper bound.
 */
export function validRevParseVerifyWords(
  words: readonly string[],
  mode: RevParseVerifyMode,
): boolean {
  const shorthand = (word: string) =>
    revParseRangeWord(word) || revParseParentMark(word) !== undefined;
  // A failed shorthand is retried as one object, with a leading "^" stripped ("^@" is ^HEAD).
  const whole = (word: string) => word.includes(':') || word.includes('{') || word.startsWith('^');
  if (words.includes('^')) {
    return false;
  }
  const plain = words.filter((word) => !shorthand(word)).length;
  if (plain > 1) {
    return false;
  }
  // A final "^@" alone shows the parents, so on a root commit it shows nothing and keeps the default.
  const parentsOnly = (word: string) =>
    !revParseRangeWord(word) && revParseParentMark(word) === '@';
  const range = words.some((word) => shorthand(word) && !whole(word) && !parentsOnly(word));
  if (mode === 'at-most-one' || (mode === 'default' && !range)) {
    return true;
  }
  return plain === 1 || words.some((word) => shorthand(word) && whole(word));
}
