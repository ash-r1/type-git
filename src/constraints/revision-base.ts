/**
 * A revision word whose object name is ":" or starts with "^", "~" or "." never resolves,
 * whatever refs exist: check_refname_format forbids "^", "~" and ":" in every ref name and a
 * component that starts with "." (and no object name starts with ".")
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
 * ".." can only resolve where a ":" (a path or message search) or a "{" (a "@{...}" or "^{...}"
 * suffix) before it can hold it, so a word with either before its first ".." is left to Git.
 *
 * Describe output ("<tag>-<n>-g<hex>") resolves only with a valid ref name before "-<n>-g" in
 * Git 2.49 and later (object-name.c:get_describe_name), so it never makes such a name resolve.
 * Older Git reads any "-g<hex>" there; type-git follows recent Git.
 *
 * Before the lookup, handle_revision_arg reads the first "^-" as "<rev>^-<n>": anything after it
 * must be a positive int for strtol_i (leading blanks, an optional "+"; Git 2.39 and later), so
 * "HEAD^-0" or "HEAD^-1x" never resolves. A range resolves before that check, but only when both
 * sides can resolve, and get_oid reads "^-" in a side only inside a path (after ":") or a "{...}"
 * suffix. The base of a final "^@" is looked up first too (any ref name, even "-1"); for a final
 * "^!" Git checks the base when it resolves. Git reads only the first "^@" or "^!" (strstr), and
 * only when it ends the word. A word with "@{" names a branch's upstream or push
 * target through the configuration, whatever the branch name is, so it is left to Git.
 */

/**
 * No ref name may contain "^", "~" or ":", and an empty one does not exist. A name that starts
 * with "." is no ref name or object name either (a ref name component cannot start with "."), and
 * a ":" or "{" after it does not help, because the part before them must resolve first (a word
 * with "@{" is left to Git before this check).
 */
function unresolvableName(name: string): boolean {
  return name === ':' || name.startsWith('.') || name.startsWith('^') || name.startsWith('~');
}

/** A range word with a side that never resolves; `undefined` when the word is not a range. */
function unresolvableRange(word: string): boolean | undefined {
  const at = word.indexOf('..');
  if (at === -1 || /[:{]/.test(word.slice(0, at))) {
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
function malformedParentTail(word: string): boolean {
  const at = word.indexOf('^-');
  if (at === -1 || at + 2 === word.length) {
    return false;
  }
  const number = /^[\t\n\v\f\r ]*\+?(\d+)$/.exec(word.slice(at + 2));
  if (!number) {
    return true;
  }
  const digits = (number[1] ?? '').replace(/^0+/, '');
  return digits === '' || digits.length > 10 || (digits.length === 10 && digits > '2147483647');
}

/**
 * Whether every "^-" in the name sits where get_oid may not read it as a suffix: inside a path
 * (after a ":" outside braces), inside a "{...}" suffix, between a "{" and a later "}" (peel_onion
 * reads a "^{...}" and get_oid an "@{...}" date up to the last "}" of the name they are given, even
 * past a "}" in a regex or "now}^-0", and get_oid strips "^0" or "~1" first), or before an "@{"
 * (a branch name that "@{upstream}" may replace through the configuration).
 */
function parentMarksShielded(name: string): boolean {
  let depth = 0;
  let braced = false;
  for (let i = 0; i < name.length; i++) {
    const char = name[i];
    if (char === '{') {
      braced ||= depth === 0;
      depth++;
    } else if (depth > 0 && char === '}') {
      depth--;
    } else if (depth === 0 && char === ':') {
      return true;
    } else if (depth === 0 && char === '^' && name[i + 1] === '-') {
      if (braced && name.includes('}', i + 2)) {
        return true;
      }
      // A later "@{" may replace the name before it; the suffixes after that "@{" still count.
      const mark = name.indexOf('@{', i + 2);
      if (mark === -1) {
        return false;
      }
      i = mark;
    }
  }
  return true;
}

/**
 * Whether handle_dotdot may resolve the range before Git checks "^-" on the whole word: each side
 * must be a name that can resolve ("@{upstream}" and the like read the branch configuration,
 * whatever the name is), and get_oid reads "^-" only inside a path or a "{...}" suffix.
 */
function rangeMayResolve(word: string): boolean {
  const at = word.indexOf('..');
  const left = word.slice(0, at);
  const right = word.slice(word[at + 2] === '.' ? at + 3 : at + 2);
  return [left, right].every(
    (side) => (side.includes('@{') || !unresolvableSide(side)) && parentMarksShielded(side),
  );
}

/** Whether the base of a final "^@" or "^!" may resolve (add_parents_only drops one "^"). */
function baseMayResolve(base: string): boolean {
  return parentMarksShielded(base.startsWith('^') ? base.slice(1) : base);
}

function malformedExcludeParent(word: string): boolean {
  if (word.includes('..') && rangeMayResolve(word)) {
    return false;
  }
  // Git reads only the first "^@" or "^!" (strstr), and only when it ends the word, and looks
  // up its base first: a ref name such as "-1" (for "^-1^@") can resolve there. A base with a
  // "^-" suffix never resolves, so Git goes on to check "^-" on the whole word.
  if (firstMarkEnds(word, '^@')) {
    return !baseMayResolve(word.slice(0, -2)) && malformedParentTail(word);
  }
  // When the base of "^!" resolves, Git checks that base for "^-" instead of the whole word.
  if (firstMarkEnds(word, '^!')) {
    const base = word.slice(0, -2);
    return baseMayResolve(base)
      ? malformedParentTail(base) && malformedParentTail(word)
      : malformedParentTail(word);
  }
  return malformedParentTail(word);
}

/**
 * "<name>@{upstream}", "@{u}" and "@{push}" read the branch.<name>.* configuration, whatever
 * the name is, so a word with "@{" is left to Git.
 */
function branchMark(word: string): boolean {
  return word.includes('@{');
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
  if (branchMark(value)) {
    return true;
  }
  // handle_revision_arg tries the whole word as a range first, then the name after one "^".
  const range = unresolvableRange(value);
  if (range === undefined) {
    return !unresolvableName(value.startsWith('^') ? value.slice(1) : value);
  }
  // After a failed range, the name left still holds "..", which no ref name, abbreviated object
  // name or ancestry suffix can (":" and "{" before it are excluded above).
  return !range;
}

/**
 * A rev-list --default value is looked up as one object name (revision.c:setup_revisions calls
 * get_oid_with_context on it), not read by handle_revision_arg: no range, "^!", "^@" or "^-"
 * suffix resolves there, and neither does a name that no ref or object can have (":" alone, or
 * one starting with "^", "~" or "."). Only a ":" (a path or message search) or a "{" (a "^{...}"
 * suffix) before the first such mark can hold it, and a word with "@{" may name a branch's
 * upstream whatever the branch name is, so those words are left to Git.
 */
export function validRevisionDefault(value: unknown): boolean {
  if (typeof value !== 'string' || value === '' || branchMark(value)) {
    return true;
  }
  if (unresolvableName(value)) {
    return false;
  }
  const mark = /\.\.|\^[!@-]/.exec(value);
  return mark === null || /[:{]/.test(value.slice(0, mark.index));
}

/**
 * Git checks the "^-" parent number before it looks the name up, so --ignore-missing does not skip
 * a word that fails it ('revision-exclude-parent' for words that start with "^",
 * 'revision-exclude-parent-separated' for revisions followed by "--").
 */
export function validExcludeParent(value: unknown, separated: boolean): boolean {
  if (typeof value !== 'string' || !(separated || value.startsWith('^'))) {
    return true;
  }
  return !malformedExcludeParent(value);
}

type Base<V extends string> = V extends `^${infer R}` ? R : V;
type UnresolvableName<N extends string> = N extends ':' | `.${string}` | `^${string}` | `~${string}`
  ? true
  : false;
type UnresolvableSide<N extends string> = UnresolvableName<N>;
type RangeSides<V extends string> = V extends `${infer L}..${infer R}`
  ? [L, R extends `.${infer S}` ? S : R]
  : never;
/** Literal form of unresolvableRange: `undefined` when the word is not a range. */
type UnresolvableRange<V extends string> = V extends `${infer Before}..${string}`
  ? Before extends `${string}${':' | '{'}${string}`
    ? undefined
    : RangeSides<V> extends ['', '']
      ? false
      : RangeSides<V> extends [infer L extends string, infer R extends string]
        ? UnresolvableSide<L> extends true
          ? true
          : UnresolvableSide<R>
        : undefined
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
type MalformedExcludeParent<V extends string> = V extends `${string}..${string}`
  ? RangeSides<V> extends [infer L extends string, infer R extends string]
    ? [SideMayResolve<L>, SideMayResolve<R>] extends [true, true]
      ? false
      : MarkedExcludeParent<V>
    : MarkedExcludeParent<V>
  : MarkedExcludeParent<V>;
/** Literal form of one side in rangeMayResolve. */
type SideMayResolve<S extends string> = S extends `${string}@{${string}`
  ? ParentMarksShielded<S>
  : UnresolvableSide<S> extends true
    ? false
    : ParentMarksShielded<S>;
/** Literal form of parentMarksShielded; the tuple counts open braces, P marks a seen "{". */
type ParentMarksShielded<
  S extends string,
  D extends 0[] = [],
  P extends boolean = false,
> = S extends `${infer C}${infer R}`
  ? C extends '{'
    ? ParentMarksShielded<R, [...D, 0], D extends [] ? true : P>
    : C extends '}'
      ? ParentMarksShielded<R, D extends [0, ...infer E extends 0[]] ? E : D, P>
      : D extends []
        ? C extends ':'
          ? true
          : S extends `^-${infer After}`
            ? [P, After] extends [true, `${string}}${string}`]
              ? true
              : After extends `${string}@{${infer Tail}`
                ? ParentMarksShielded<Tail, [0], true>
                : false
            : ParentMarksShielded<R, D, P>
        : ParentMarksShielded<R, D, P>
  : true;
type BaseMayResolve<B extends string> = ParentMarksShielded<B extends `^${infer R}` ? R : B>;
type MarkedExcludeParent<V extends string> = V extends `${infer A}^@`
  ? A extends `${string}^@${string}`
    ? ExcludeParentTail<V>
    : BaseMayResolve<A> extends true
      ? false
      : ExcludeParentTail<V>
  : V extends `${infer B}^!`
    ? B extends `${string}^!${string}`
      ? ExcludeParentTail<V>
      : BaseMayResolve<B> extends true
        ? ExcludeParentTail<B> extends true
          ? ExcludeParentTail<V>
          : false
        : ExcludeParentTail<V>
    : ExcludeParentTail<V>;
type ExcludeParentTail<V extends string> = V extends `${string}^-${infer T}`
  ? T extends ''
    ? false
    : {} extends Record<T, unknown>
      ? false // A template number such as `${number}` stays a runtime check.
      : PositiveInt<T> extends true
        ? false
        : true
  : false;
type ValidWord<V extends string> =
  MalformedExcludeParent<V> extends true
    ? false
    : V extends `${string}@{${string}`
      ? true
      : ValidRangeOrName<V>;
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

/** Literal form of validExcludeParent; a wide string stays a runtime check. */
export type ExcludeParentLiteral<V, Separated extends boolean> = [V] extends [string]
  ? string extends V
    ? true
    : V extends `^${string}`
      ? MalformedExcludeParent<V> extends true
        ? false
        : true
      : Separated extends true
        ? MalformedExcludeParent<V> extends true
          ? false
          : true
        : true
  : true;

/** Literal form of the mark check in validRevisionDefault. */
type DefaultMarksShielded<S extends string> = S extends `${'..' | '^!' | '^@' | '^-'}${string}`
  ? false
  : S extends `${infer C}${infer R}`
    ? C extends ':' | '{'
      ? true
      : DefaultMarksShielded<R>
    : true;

/** Literal form of validRevisionDefault; a wide string stays a runtime check. */
export type RevisionDefaultLiteral<V> = [V] extends [string]
  ? string extends V
    ? true
    : V extends '' | `${string}@{${string}`
      ? true
      : UnresolvableName<V> extends true
        ? false
        : DefaultMarksShielded<V>
  : true;
