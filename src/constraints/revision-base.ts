/**
 * A revision word whose object name is ":" or "." or starts with "^" or "~" never resolves,
 * whatever refs exist: check_refname_format forbids "^", "~" and ":" in every ref name and a
 * component that is "." (and "." is no object name)
 * (object-name.c:get_oid_with_context). setup_revisions then dies with "bad revision" when the
 * word starts with "^" or a "--" follows (revision.c:setup_revisions/handle_revision_arg);
 * otherwise it tries the word as a path, which depends on the work tree.
 * - 'revision-base' checks words that start with "^" (the base follows that one "^").
 * - 'revision-base-separated' checks every word, for revisions followed by "--".
 * The empty word and a lone "^" have their own rules; "^!", "^-" and "^@" can name refs "!", "-"
 * or HEAD, so they are left to Git.
 *
 * A range ("A..B" or "A...B", split at the first "..") fails the same way when one side is such a
 * name or starts with "." (no ref name component starts with "."); an empty side means HEAD
 * (revision.c:handle_dotdot). Git then tries the whole word as one object name, and a name with
 * ".." can only resolve where ":" (a path or message search) or "{" (a "@{...}" or "^{...}"
 * suffix) can hold it, so a word with either is left to Git.
 *
 * Before the lookup, handle_revision_arg reads the first "^-" as "<rev>^-<n>": anything after it
 * must be a positive int for strtol_i (leading blanks, an optional "+"), so "HEAD^-0" or
 * "HEAD^-1x" never resolves. Only a word with ":" or "{" can resolve before that check, as a
 * range or as the base of "^@", so such a word is left to Git; for "^!" Git checks the base.
 * Git reads only the first "^@" or "^!" (strstr), and only when it ends the word.
 */

/**
 * No ref name may contain "^", "~" or ":", and an empty one does not exist. A lone "." is no ref
 * name or object name either (a ref name component cannot be "." or start with one).
 */
function unresolvableName(name: string): boolean {
  return name === ':' || name === '.' || name.startsWith('^') || name.startsWith('~');
}

/** A range word with a side that never resolves; `undefined` when the word is not a range. */
function unresolvableRange(word: string): boolean | undefined {
  if (word.includes(':') || word.includes('{')) {
    return undefined;
  }
  const at = word.indexOf('..');
  if (at === -1) {
    return undefined;
  }
  const left = word.slice(0, at);
  const right = word.slice(word[at + 2] === '.' ? at + 3 : at + 2);
  if (left === '' && right === '') {
    // ".." and "..." are HEAD..HEAD (or a path "..", which Git tries first).
    return false;
  }
  return unresolvableSide(left) || unresolvableSide(right);
}

/** A range side can also not start with ".": no ref name component or object name does. */
function unresolvableSide(side: string): boolean {
  return unresolvableName(side) || side.startsWith('.');
}

/** The first `mark` in the word is the one that ends it (strstr, then `!mark[2]`). */
function firstMarkEnds(word: string, mark: string): boolean {
  return word.endsWith(mark) && word.indexOf(mark) === word.length - mark.length;
}

/** A "^-" with a parent number that strtol_i rejects or that is below 1. */
function malformedExcludeParent(word: string): boolean {
  if (/[:{]/.test(word)) {
    // Git only reads the first "^@" or "^!" (strstr), and only when it ends the word.
    if (word.includes('..') || firstMarkEnds(word, '^@')) {
      return false;
    }
    // When the base of "^!" resolves, Git checks that base for "^-" instead.
    if (firstMarkEnds(word, '^!')) {
      word = word.slice(0, -2);
    }
  }
  const at = word.indexOf('^-');
  if (at === -1 || at + 2 === word.length) {
    return false;
  }
  const number = /^[\t\n\v\f\r ]*(\+?)(\d+)$/.exec(word.slice(at + 2));
  if (!number) {
    return true;
  }
  const digits = (number[2] ?? '').replace(/^0+/, '');
  return digits === '' || digits.length > 10 || (digits.length === 10 && digits > '2147483647');
}

export function validRevisionBase(value: unknown, separated: boolean): boolean {
  if (typeof value !== 'string' || value === '' || value === '^') {
    return true;
  }
  if (!(separated || value.startsWith('^'))) {
    return true;
  }
  if (malformedExcludeParent(value)) {
    return false;
  }
  // handle_revision_arg tries the whole word as a range first, then the name after one "^".
  const range = unresolvableRange(value);
  if (range === undefined) {
    return !unresolvableName(value.startsWith('^') ? value.slice(1) : value);
  }
  // After a failed range, the name left still holds "..", which no ref name, abbreviated object
  // name or ancestry suffix can (":" and "{" are excluded above).
  return !range;
}

type Base<V extends string> = V extends `^${infer R}` ? R : V;
type UnresolvableName<N extends string> = N extends ':' | '.' | `^${string}` | `~${string}`
  ? true
  : false;
type UnresolvableSide<N extends string> = N extends `.${string}` ? true : UnresolvableName<N>;
type RangeSides<V extends string> = V extends `${infer L}..${infer R}`
  ? [L, R extends `.${infer S}` ? S : R]
  : never;
/** Literal form of unresolvableRange: `undefined` when the word is not a range. */
type UnresolvableRange<V extends string> = V extends `${string}${':' | '{'}${string}`
  ? undefined
  : [RangeSides<V>] extends [never]
    ? undefined
    : RangeSides<V> extends ['', '']
      ? false
      : RangeSides<V> extends [infer L extends string, infer R extends string]
        ? UnresolvableSide<L> extends true
          ? true
          : UnresolvableSide<R>
        : undefined;
type Blank = ' ' | '\t' | '\n' | '\v' | '\f' | '\r';
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type TrimBlanks<S extends string> = S extends `${Blank}${infer R}` ? TrimBlanks<R> : S;
type AllDigits<S extends string> = S extends `${Digit}${infer R}`
  ? R extends ''
    ? true
    : AllDigits<R>
  : false;
type TrimZeros<S extends string> = S extends `0${infer R}` ? TrimZeros<R> : S;
type Length<S extends string, A extends unknown[] = []> = S extends `${string}${infer R}`
  ? Length<R, [...A, 0]>
  : A['length'];
type DigitsBelow = {
  '0': never;
  '1': '0';
  '2': '0' | '1';
  '3': '0' | '1' | '2';
  '4': '0' | '1' | '2' | '3';
  '5': '0' | '1' | '2' | '3' | '4';
  '6': '0' | '1' | '2' | '3' | '4' | '5';
  '7': '0' | '1' | '2' | '3' | '4' | '5' | '6';
  '8': '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7';
  '9': '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
};
/** Whether digits A are at most digits B of the same length. */
type AtMost<A extends string, B extends string> = A extends `${infer X}${infer Ra}`
  ? B extends `${infer Y extends keyof DigitsBelow}${infer Rb}`
    ? X extends Y
      ? AtMost<Ra, Rb>
      : X extends DigitsBelow[Y]
        ? true
        : false
    : false
  : true;
/** Literal form of strtol_i accepting a value of at least 1. */
type PositiveInt<T extends string> =
  TrimBlanks<T> extends `+${infer D}` ? PositiveDigits<D> : PositiveDigits<TrimBlanks<T>>;
type PositiveDigits<D extends string> =
  AllDigits<D> extends true
    ? TrimZeros<D> extends ''
      ? false
      : Length<TrimZeros<D>> extends 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
        ? true
        : Length<TrimZeros<D>> extends 10
          ? AtMost<TrimZeros<D>, '2147483647'>
          : false
    : false;
/** Literal form of malformedExcludeParent. */
type MalformedExcludeParent<V extends string> = V extends `${string}${':' | '{'}${string}`
  ? V extends `${string}..${string}`
    ? false
    : V extends `${infer A}^@`
      ? A extends `${string}^@${string}`
        ? ExcludeParentTail<V>
        : false
      : V extends `${infer B}^!`
        ? B extends `${string}^!${string}`
          ? ExcludeParentTail<V>
          : ExcludeParentTail<B>
        : ExcludeParentTail<V>
  : ExcludeParentTail<V>;
type ExcludeParentTail<V extends string> = V extends `${string}^-${infer T}`
  ? T extends ''
    ? false
    : PositiveInt<T> extends true
      ? false
      : true
  : false;
type ValidWord<V extends string> =
  MalformedExcludeParent<V> extends true ? false : ValidRangeOrName<V>;
type ValidRangeOrName<V extends string> =
  UnresolvableRange<V> extends undefined
    ? UnresolvableName<Base<V>> extends true
      ? false
      : true
    : UnresolvableRange<V> extends true
      ? false
      : true;

/** Literal form of validRevisionBase; a wide string stays a runtime check. */
export type RevisionBaseLiteral<V, Separated extends boolean> = [V] extends [string]
  ? string extends V
    ? true
    : V extends '' | '^'
      ? true
      : V extends `^${string}`
        ? ValidWord<V>
        : Separated extends true
          ? ValidWord<V>
          : true
  : true;
