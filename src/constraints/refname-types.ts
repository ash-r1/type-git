/** Type-level mirror of refname.ts:branchNameSyntax for literal branch names. */
type ControlCharacter =
  | '\x00'
  | '\x01'
  | '\x02'
  | '\x03'
  | '\x04'
  | '\x05'
  | '\x06'
  | '\x07'
  | '\x08'
  | '\x09'
  | '\x0a'
  | '\x0b'
  | '\x0c'
  | '\x0d'
  | '\x0e'
  | '\x0f'
  | '\x10'
  | '\x11'
  | '\x12'
  | '\x13'
  | '\x14'
  | '\x15'
  | '\x16'
  | '\x17'
  | '\x18'
  | '\x19'
  | '\x1a'
  | '\x1b'
  | '\x1c'
  | '\x1d'
  | '\x1e'
  | '\x1f'
  | '\x7f';
type ForbiddenRefnameText =
  | ControlCharacter
  | ' '
  | '*'
  | ':'
  | '?'
  | '['
  | '\\'
  | '^'
  | '~'
  | '..'
  | '/.'
  | '//'
  | '.lock/';
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type Digits<S extends string> = S extends ''
  ? true
  : S extends `${Digit}${infer R}`
    ? Digits<R>
    : false;
/** strtol text that is a positive decimal: leading spaces, an optional '+', then digits. */
type PositiveDecimal<S extends string> =
  S extends `${' ' | '\t' | '\n' | '\v' | '\f' | '\r'}${infer R}`
    ? PositiveDecimal<R>
    : S extends `+${infer R}`
      ? PositiveDigits<R>
      : PositiveDigits<S>;
type PositiveDigits<S extends string> = S extends `0${infer R}`
  ? PositiveDigits<R>
  : S extends `${Exclude<Digit, '0'>}${infer R}`
    ? Digits<R>
    : false;
/** The original text after the first @{upstream}, @{u} or @{push} mark, matched case-insensitively. */
type AfterMark<S extends string> = S extends `@{${infer Body}}${infer R}`
  ? Lowercase<Body> extends 'u' | 'upstream' | 'push'
    ? R
    : S extends `${infer _C}${infer Rest}`
      ? AfterMark<Rest>
      : never
  : S extends `${infer _C}${infer Rest}`
    ? AfterMark<Rest>
    : never;
/** The literal text after the last rewritable mark. */
type LastTail<S extends string> = [AfterMark<S>] extends [never] ? S : LastTail<AfterMark<S>>;
/** The literal tail after the rewritable parts, or never when nothing can be rewritten. */
type InterpretedTail<V extends string> = V extends `@{-${infer N}}${infer R}`
  ? PositiveDecimal<N> extends true
    ? LastTail<R>
    : [AfterMark<V>] extends [never]
      ? never
      : LastTail<V>
  : [AfterMark<V>] extends [never]
    ? never
    : LastTail<V>;
type RefnameFormat<R extends string> = R extends `${string}${ForbiddenRefnameText}${string}`
  ? false
  : R extends `${string}${'/' | '.' | '.lock'}`
    ? false
    : R extends `${string}@{${string}`
      ? false
      : true;

/** `true` unless a literal name is refused by check_branch_ref in every repository. */
export type BranchNameLiteral<V> = V extends string
  ? string extends V
    ? true
    : V extends `-${string}` | 'HEAD'
      ? false
      : V extends `${string}@{${string}`
        ? [InterpretedTail<V>] extends [never]
          ? false
          : V extends `${string}:${string}`
            ? false
            : RefnameFormat<`refs/heads/x${InterpretedTail<V>}`>
        : RefnameFormat<`refs/heads/${V}`>
  : false;

/** check_refname_format of refs/tags/<name>, with no flags and no interpretation. */
export type TagRefnameLiteral<V> = V extends string
  ? string extends V
    ? true
    : RefnameFormat<`refs/tags/${V}`>
  : false;

/** check_refname_format of refs/bisect/<term> (bisect.c:check_term_format), no flags. */
export type BisectTermLiteral<V> = V extends string
  ? string extends V
    ? true
    : RefnameFormat<`refs/bisect/${V}`>
  : false;

/** check_refname_format of refs/heads/<name> (init --initial-branch), with no flags. */
export type InitialBranchLiteral<V> = V extends string
  ? string extends V
    ? true
    : RefnameFormat<`refs/heads/${V}`>
  : false;

/** `true` unless a literal name is refused by check_tag_ref (no interpretation). */
export type TagNameLiteral<V> = V extends string
  ? string extends V
    ? true
    : V extends `-${string}` | 'HEAD'
      ? false
      : RefnameFormat<`refs/tags/${V}`>
  : false;

/** check_refname_format(REFNAME_ALLOW_ONELEVEL) for literal refs; no interpretation. */
export type RefnameOnelevelLiteral<V> = V extends string
  ? string extends V
    ? true
    : V extends '' | '@' | `${'.' | '/'}${string}`
      ? false
      : RefnameFormat<V>
  : false;

/** validForkedPattern for literal values: a glob special or '@', or a valid dwim expansion. */
export type ForkedPatternLiteral<V> = V extends string
  ? string extends V
    ? true
    : V extends `${string}${'?' | '*' | '[' | '@'}${string}`
      ? true
      : RefnameOnelevelLiteral<V> extends true
        ? true
        : RefnameFormat<`refs/remotes/${V}/HEAD`>
  : false;

/** validUpstreamName for literal values: an '@', or a valid dwim expansion. */
export type UpstreamNameLiteral<V> = V extends string
  ? string extends V
    ? true
    : V extends `${string}@${string}`
      ? true
      : RefnameOnelevelLiteral<V> extends true
        ? true
        : RefnameFormat<`refs/remotes/${V}/HEAD`>
  : false;

type DirSeparator = '/' | '\\';
/** The text after the last separator of S, or S itself when it has none. */
type AfterLastSeparator<S extends string> = S extends `${string}${DirSeparator}${infer R}`
  ? AfterLastSeparator<R>
  : S;
type StripTrailing<S extends string> = S extends `${infer R}${DirSeparator}` ? StripTrailing<R> : S;

/**
 * `true` unless `git worktree add <path>` without -b, -B or --detach is refused for every
 * repository because the branch name derived from the literal path fails check_branch_ref.
 * Mirrors refname.ts:validWorktreeDefaultBranch: only the last component is checked, because
 * whether leading or trailing separators stay in the name depends on the Git version (2.55 keeps
 * a leading one and a trailing one after an inner separator, 2.56 drops them); an empty or
 * separator-only path depends on the current subdirectory.
 */
export type WorktreeDefaultBranchLiteral<V> = V extends string
  ? string extends V
    ? true
    : StripTrailing<V> extends ''
      ? true
      : BranchNameLiteral<AfterLastSeparator<StripTrailing<V>>>
  : false;
type RootRefCharacter =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'I'
  | 'J'
  | 'K'
  | 'L'
  | 'M'
  | 'N'
  | 'O'
  | 'P'
  | 'Q'
  | 'R'
  | 'S'
  | 'T'
  | 'U'
  | 'V'
  | 'W'
  | 'X'
  | 'Y'
  | 'Z'
  | '_'
  | '-';
type RootRefSyntax<S extends string> = S extends ''
  ? true
  : S extends `${RootRefCharacter}${infer R}`
    ? RootRefSyntax<R>
    : false;
/** refs.c:is_root_ref for a literal name. */
type RootRef<S extends string> = S extends 'FETCH_HEAD' | 'MERGE_HEAD'
  ? false
  : RootRefSyntax<S> extends true
    ? S extends
        | `${string}_HEAD`
        | 'HEAD'
        | 'AUTO_MERGE'
        | 'BISECT_EXPECTED_REV'
        | 'NOTES_MERGE_PARTIAL'
        | 'NOTES_MERGE_REF'
        | 'MERGE_AUTOSTASH'
      ? true
      : false
    : false;
type HexDigit =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'a'
  | 'b'
  | 'c'
  | 'd'
  | 'e'
  | 'f'
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F';
/** The first 40 characters are hex digits, which both object formats need. */
type OidHexPrefix<S extends string, N extends readonly unknown[] = []> = N['length'] extends 40
  ? true
  : S extends `${HexDigit}${infer R}`
    ? OidHexPrefix<R, [...N, 0]>
    : false;
/** `string` and template types with holes are nonliteral: their checks run at runtime. */
type Literal<S, Check> = S extends string ? ({} extends Record<S, unknown> ? true : Check) : false;
type ReflogWriteRef<S extends string> =
  RootRef<S> extends true
    ? true
    : S extends `${string}/${string}`
      ? RefnameOnelevelLiteral<S>
      : false;

/** cmd_reflog_write: a root ref or a ref name with no flags, then two hex object IDs. */
export type ReflogWriteOperandsLiteral<V> = V extends readonly [
  infer Ref,
  infer Old,
  infer New,
  unknown,
]
  ? [
      Literal<Ref, Ref extends string ? ReflogWriteRef<Ref> : false>,
      Literal<Old, Old extends string ? OidHexPrefix<Old> : false>,
      Literal<New, New extends string ? OidHexPrefix<New> : false>,
    ] extends [true, true, true]
    ? true
    : false
  : true;

/** reflog.c:reflog_delete needs "@{" in every word, with a name before the first one. */
export type ReflogSelectorLiteral<V> = Literal<
  V,
  V extends `@{${string}` ? false : V extends `${string}@{${string}` ? true : false
>;

/** notes.c:expand_notes_ref, then check_refname_format; see validNotesRef in notes.ts. */
export type NotesRefLiteral<V> = Literal<
  V,
  V extends string
    ? RefnameOnelevelLiteral<
        V extends `refs/notes/${string}`
          ? V
          : V extends `notes/${string}`
            ? `refs/${V}`
            : `refs/notes/${V}`
      >
    : false
>;
