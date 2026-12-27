/**
 * The atom names of ref-format.ts (ATOMS, from ref-filter.c valid_atom); ref-format-types.test.ts
 * checks that the two lists agree.
 */
export type RefFilterAtomName =
  | 'refname'
  | 'objecttype'
  | 'objectsize'
  | 'objectname'
  | 'deltabase'
  | 'tree'
  | 'parent'
  | 'numparent'
  | 'object'
  | 'type'
  | 'tag'
  | 'author'
  | 'authorname'
  | 'authoremail'
  | 'authordate'
  | 'committer'
  | 'committername'
  | 'committeremail'
  | 'committerdate'
  | 'tagger'
  | 'taggername'
  | 'taggeremail'
  | 'taggerdate'
  | 'creator'
  | 'creatordate'
  | 'describe'
  | 'subject'
  | 'body'
  | 'trailers'
  | 'contents'
  | 'signature'
  | 'raw'
  | 'upstream'
  | 'push'
  | 'symref'
  | 'flag'
  | 'HEAD'
  | 'color'
  | 'worktreepath'
  | 'align'
  | 'end'
  | 'if'
  | 'then'
  | 'else'
  | 'rest'
  | 'ahead-behind'
  | 'is-base';
type AtomName<A extends string> = A extends `${infer N}:${string}` ? N : A;
/** parse_ref_filter_atom for a literal atom: an optional '*' and a known name. */
type RefFilterAtomLiteral<A extends string> = A extends `*${infer Rest}`
  ? Rest extends ''
    ? false
    : AtomName<Rest> extends RefFilterAtomName
      ? true
      : false
  : AtomName<A> extends RefFilterAtomName
    ? true
    : false;
type WithoutVersion<K extends string> = K extends `version:${infer Rest}`
  ? Rest
  : K extends `v:${infer Rest}`
    ? Rest
    : K;
/**
 * Literal form of ref-format.ts:validRefSortKey (parse_ref_sorting): an optional '-', an optional
 * "version:" or "v:", then an atom with a known name. The atom's argument is checked at runtime.
 */
export type RefSortKeyLiteral<V> = V extends string
  ? {} extends Record<V, unknown>
    ? true // Nonliteral templates and dynamic strings remain runtime inputs.
    : RefFilterAtomLiteral<WithoutVersion<V extends `-${infer K}` ? K : V>>
  : false;
