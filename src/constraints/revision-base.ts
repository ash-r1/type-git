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
 */
export function validRevisionBase(value: unknown, separated: boolean): boolean {
  if (typeof value !== 'string' || value === '' || value === '^') {
    return true;
  }
  if (!(separated || value.startsWith('^'))) {
    return true;
  }
  const base = value.startsWith('^') ? value.slice(1) : value;
  return !(base === ':' || base.startsWith('^') || base.startsWith('~'));
}

type Base<V extends string> = V extends `^${infer R}` ? R : V;
/** Literal form of validRevisionBase; a wide string stays a runtime check. */
export type RevisionBaseLiteral<V, Separated extends boolean> = [V] extends [string]
  ? string extends V
    ? true
    : V extends '' | '^'
      ? true
      : V extends `^${string}`
        ? Base<V> extends ':' | `^${string}` | `~${string}`
          ? false
          : true
        : Separated extends true
          ? V extends ':' | `~${string}`
            ? false
            : true
          : true
  : true;
