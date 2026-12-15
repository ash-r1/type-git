/** Type-level mirror of commit-ident.ts:validCommitAuthor for literal --author values. */
type Crud =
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
  | ' '
  | ','
  | ':'
  | ';'
  | '<'
  | '>'
  | '"'
  | '\\'
  | "'";
/** Whether the name text before '<' has a character that ident.c does not strip as crud. */
type HasNonCrud<S extends string> = S extends `${infer C}${infer R}`
  ? C extends Crud
    ? HasNonCrud<R>
    : true
  : false;

/** `true` unless a literal --author value is refused by split_ident_line or fmt_ident. */
export type CommitAuthorLiteral<V> = V extends string
  ? string extends V
    ? true
    : V extends `${string}>${string}`
      ? V extends `${infer Name}<${infer Rest}`
        ? Rest extends `${string}>${string}`
          ? HasNonCrud<Name>
          : false
        : false
      : true
  : false;

type ExpiryDigit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type ExpiryLower =
  | 'a'
  | 'b'
  | 'c'
  | 'd'
  | 'e'
  | 'f'
  | 'g'
  | 'h'
  | 'i'
  | 'j'
  | 'k'
  | 'l'
  | 'm'
  | 'n'
  | 'o'
  | 'p'
  | 'q'
  | 'r'
  | 's'
  | 't'
  | 'u'
  | 'v'
  | 'w'
  | 'x'
  | 'y'
  | 'z';
type ExpiryLetter = ExpiryLower | Uppercase<ExpiryLower>;
type ExpiryMonth =
  | 'january'
  | 'february'
  | 'march'
  | 'april'
  | 'may'
  | 'june'
  | 'july'
  | 'august'
  | 'september'
  | 'october'
  | 'november'
  | 'december';
/** date.c approxidate_alpha: a word that touches before any number (see commit-ident.ts). */
type ExpiryWordTouches<W extends string> = W extends
  | 'never'
  | 'yesterday'
  | 'noon'
  | 'midnight'
  | 'tea'
  | 'pm'
  | 'am'
  | 'now'
  | 'today'
  | 'one'
  | 'two'
  | 'three'
  | 'four'
  | 'five'
  | 'six'
  | 'seven'
  | 'eight'
  | 'nine'
  | 'ten'
  | 'last'
  ? true
  : W extends `${infer _A}${infer _B}${infer _C}${string}`
    ? [Extract<ExpiryMonth, `${W}${string}`>] extends [never]
      ? false
      : true
    : false;
type ExpiryScan<S extends string, W extends string = ''> = S extends `${infer C}${infer R}`
  ? C extends ExpiryDigit
    ? true
    : C extends ExpiryLetter
      ? ExpiryScan<R, `${W}${Lowercase<C>}`>
      : ExpiryWordTouches<W> extends true
        ? true
        : ExpiryScan<R>
  : ExpiryWordTouches<W>;
/** date.c:parse_expiry_date for a literal value; see validExpiryDate in commit-ident.ts. */
export type ExpiryDateLiteral<V> = V extends string
  ? {} extends Record<V, unknown>
    ? true // Nonliteral templates and dynamic strings remain runtime inputs.
    : V extends 'never' | 'false' | 'all' | 'now'
      ? true
      : ExpiryScan<V>
  : false;
/** Literal form of commit-ident.ts:validIdentLine for `format-patch --from=<ident>`. */
export type IdentLineLiteral<V> = V extends string
  ? // `string` and template types with holes are nonliteral: their checks run at runtime.
    {} extends Record<V, unknown>
    ? true
    : V extends `${string}<${infer Mail}`
      ? Mail extends `${string}>${string}`
        ? true
        : false
      : false
  : true;
