/**
 * A revision word whose object name is ":" or starts with "^" or "~" never resolves, whatever refs
 * exist: check_refname_format forbids those characters in every ref name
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
 */

/** No ref name may contain "^", "~" or ":", and an empty one does not exist. */
function unresolvableName(name: string): boolean {
  return name === ':' || name.startsWith('^') || name.startsWith('~');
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

export function validRevisionBase(value: unknown, separated: boolean): boolean {
  if (typeof value !== 'string' || value === '' || value === '^') {
    return true;
  }
  if (!(separated || value.startsWith('^'))) {
    return true;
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
type UnresolvableName<N extends string> = N extends ':' | `^${string}` | `~${string}`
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
type ValidWord<V extends string> =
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
