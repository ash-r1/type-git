import type { StringCallbackParser } from './string-callback.js';
import type { STRING_CALLBACKS } from './string-callbacks.generated.js';
import type { UrlBytes } from './url-byte-types.js';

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
  | 'f';
type AsciiByte = UrlBytes[Extract<
  keyof UrlBytes,
  `${'0' | '1' | '2' | '3' | '4' | '5' | '6' | '7'}${HexDigit}`
>];
type Profile<P extends StringCallbackParser> = (typeof STRING_CALLBACKS)[P];
type Dynamic<S extends string, N extends readonly unknown[] = []> = {} extends Record<S, unknown>
  ? true
  : `${number}` extends S
    ? true
    : `${bigint}` extends S
      ? true
      : N['length'] extends 128
        ? true
        : S extends `${infer _C}${infer R}`
          ? Dynamic<R, readonly [...N, 0]>
          : S extends ''
            ? false
            : true;
// Walk to the FIRST separator. A symbolic prefix may itself contain separators,
// so a template such as `${string}:` must not be rejected as an empty right side.
type Pair<
  S extends string,
  Sep extends string,
  Optional extends boolean,
  Seen extends boolean = false,
  N extends readonly unknown[] = [],
> = string extends S
  ? true
  : N['length'] extends 128
    ? true
    : S extends `${Sep}${infer Rest}`
      ? Seen extends false
        ? false
        : Rest extends ''
          ? false
          : true
      : S extends ''
        ? Optional extends true
          ? Seen
          : false
        : S extends `${infer C}${infer Rest}`
          ? string extends C
            ? true
            : Pair<Rest, Sep, Optional, true, readonly [...N, 0]>
          : true;
type TokenProjection<P, T extends string, Value> = P extends { projection: { values: infer M } }
  ? T extends keyof M
    ? M[T]
    : Value
  : Value;
type TokenList<
  S extends string,
  P,
  Value,
  Token extends string = '',
  N extends readonly unknown[] = [],
> = N['length'] extends 128
  ? { valid: true; value: string }
  : P extends { separators: readonly (infer Sep)[]; exact: readonly (infer E)[] }
    ? S extends `${infer C}${infer Rest}`
      ? C extends Sep
        ? Token extends ''
          ? TokenList<Rest, P, Value, '', readonly [...N, 0]>
          : Token extends E
            ? TokenList<Rest, P, TokenProjection<P, Token, Value>, '', readonly [...N, 0]>
            : { valid: false }
        : TokenList<Rest, P, Value, `${Token}${C}`, readonly [...N, 0]>
      : Token extends ''
        ? { valid: true; value: Value }
        : Token extends E
          ? { valid: true; value: TokenProjection<P, Token, Value> }
          : { valid: false }
    : { valid: false };
type Projected<V, P extends StringCallbackParser> = Profile<P> extends {
  kind: 'token-list';
  projection: { initial: infer Initial };
}
  ? V extends string
    ? V extends object
      ? { valid: true; value: string }
      : Dynamic<V> extends true
        ? { valid: true; value: string }
        : TokenList<V, Profile<P>, Initial>
    : { valid: false }
  : { valid: true; value: V };
export type StringCallbackValue<V, P extends StringCallbackParser> = Projected<V, P> extends {
  value: infer Value;
}
  ? Value
  : V;
// Inspect at most two concrete code units; long literals cannot become budget fallbacks.
type ByteCharacter<S extends string> = S extends `${infer First}${infer Rest}`
  ? Dynamic<First> extends true
    ? true
    : First extends AsciiByte
      ? Rest extends ''
        ? true
        : Rest extends `${infer Second}${infer _Tail}`
          ? Dynamic<Second>
          : true
      : false
  : true;
type AsciiWhitespace = ' ' | '\t' | '\n' | '\r' | '\v' | '\f';
type TrimAsciiLeft<S extends string> = S extends `${AsciiWhitespace}${infer Rest}`
  ? TrimAsciiLeft<Rest>
  : S;
type TrimAsciiRight<S extends string> = S extends `${infer Rest}${AsciiWhitespace}`
  ? TrimAsciiRight<Rest>
  : S;
type ResetState = { ordinary: boolean; exclusive: boolean; invalid: boolean };
type ResetToken<P, Token extends string, State extends ResetState> = P extends {
  reset: infer Reset;
  ordinary: readonly (infer Ordinary)[];
  exclusive: readonly (infer Exclusive)[];
}
  ? TrimAsciiRight<TrimAsciiLeft<Token>> extends infer Text
    ? Text extends Reset
      ? { ordinary: false; exclusive: false; invalid: false }
      : Text extends Ordinary
        ? { ordinary: true; exclusive: State['exclusive']; invalid: State['invalid'] }
        : Text extends Exclusive
          ? { ordinary: State['ordinary']; exclusive: true; invalid: State['invalid'] }
          : { ordinary: State['ordinary']; exclusive: State['exclusive']; invalid: true }
    : never
  : { ordinary: false; exclusive: false; invalid: true };
type ResetStateValid<State extends ResetState> = State['invalid'] extends true
  ? false
  : State['ordinary'] extends true
    ? State['exclusive'] extends true
      ? false
      : true
    : true;
type ResetTokenList<
  S extends string,
  P,
  Token extends string = '',
  State extends ResetState = { ordinary: false; exclusive: false; invalid: false },
  N extends readonly unknown[] = [],
> = N['length'] extends 128
  ? true
  : P extends { separator: infer Separator }
    ? S extends `${infer C}${infer Rest}`
      ? C extends Separator
        ? ResetTokenList<Rest, P, '', ResetToken<P, Token, State>, readonly [...N, 0]>
        : ResetTokenList<Rest, P, `${Token}${C}`, State, readonly [...N, 0]>
      : ResetStateValid<ResetToken<P, Token, State>>
    : false;
type TrailingTokenList<
  S extends string,
  Separator extends string,
  Exact extends string,
  N extends readonly unknown[] = [],
> = N['length'] extends 128
  ? true
  : S extends `${infer Token}${Separator}${infer Rest}`
    ? Token extends Exact
      ? TrailingTokenList<Rest, Separator, Exact, readonly [...N, 0]>
      : false
    : S extends '' | Exact
      ? true
      : false;
type DirstatDigits<S extends string> = S extends ''
  ? true
  : S extends `${ScoreDigit}${infer Rest}`
    ? DirstatDigits<Rest>
    : false;
type DirstatToken<S extends string, Exact extends string> = S extends Exact
  ? true
  : S extends `${ScoreDigit}${string}`
    ? S extends `${infer Whole}.${infer Fraction}`
      ? false extends DirstatDigits<Whole> | DirstatDigits<Fraction>
        ? false
        : true
      : DirstatDigits<S>
    : false;
type DirstatTokens<
  S extends string,
  Separator extends string,
  Exact extends string,
> = S extends `${infer Token}${Separator}${infer Rest}`
  ? DirstatToken<Token, Exact> extends true
    ? DirstatTokens<Rest, Separator, Exact>
    : false
  : DirstatToken<S, Exact>;
type CharacterMembers<S extends string> = S extends `${infer C}${infer Rest}`
  ? C | CharacterMembers<Rest>
  : never;
type CharacterSetLoop<
  S extends string,
  Allowed extends string,
  N extends readonly unknown[] = [],
> = N['length'] extends 128
  ? true
  : S extends `${infer C}${infer Rest}`
    ? C extends Allowed
      ? CharacterSetLoop<Rest, Allowed, readonly [...N, 0]>
      : false
    : true;
// Reject known forbidden ASCII even beyond the finite literal-analysis budget. Plain `string`
// is accepted first: matching it against the forbidden-character template costs one template
// type per ASCII byte on every call.
type CharacterSetText<S extends string, Characters extends string> = string extends S
  ? true
  : S extends `${string}${Exclude<AsciiByte, CharacterMembers<Characters>>}${string}`
    ? false
    : Dynamic<S> extends true
      ? true
      : CharacterSetLoop<S, CharacterMembers<Characters>>;
/** Free text with a required non-blank character and forbidden first or inner characters. */
type TextValue<
  S extends string,
  Blank extends string,
  First extends string,
  Forbidden extends string,
> = S extends `${CharacterMembers<First>}${string}`
  ? false
  : S extends `${string}${CharacterMembers<Forbidden>}${string}`
    ? false
    : S extends ''
      ? false
      : Dynamic<S> extends true
        ? true
        : CharacterSetLoop<S, CharacterMembers<Blank>> extends true
          ? false
          : true;
type ScoreDigit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type ScoreForbiddenAscii = Exclude<AsciiByte, ScoreDigit | '.' | '%'>;
type ScoreLoop<
  S extends string,
  Dot extends boolean = false,
  N extends readonly unknown[] = [],
> = N['length'] extends 128
  ? true
  : S extends '' | '%'
    ? true
    : S extends `.${infer Rest}`
      ? Dot extends true
        ? false
        : ScoreLoop<Rest, true, readonly [...N, 0]>
      : S extends `${infer C}${infer Rest}`
        ? C extends ScoreDigit
          ? ScoreLoop<Rest, Dot, readonly [...N, 0]>
          : false
        : true;
// Reject guaranteed malformed ASCII and punctuation before the shared dynamic/budget escape hatch.
type ScoreHasFollowingPercentText<S extends string> = S extends `${string}%${infer After}`
  ? After extends ''
    ? false
    : After extends `${infer First}${infer _Rest}`
      ? Dynamic<First> extends false
        ? true
        : false
      : false
  : false;
type ScorePart<S extends string> = S extends `${string}${ScoreForbiddenAscii}${string}`
  ? false
  : S extends `${string}.${string}.${string}` | `${string}%${string}%${string}`
    ? false
    : ScoreHasFollowingPercentText<S> extends true
      ? false
      : Dynamic<S> extends true
        ? true
        : ScoreLoop<S>;
type ScoreText<S extends string, Parts extends 1 | 2> = Parts extends 2
  ? S extends `${infer Left}/${infer Right}`
    ? false extends ScorePart<Left> | ScorePart<Right>
      ? false
      : true
    : ScorePart<S>
  : ScorePart<S>;
type AsciiLetter =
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
  | 'z'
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
  | 'Z';
/** Whether a literal is a nonempty run of ASCII letters; long or dynamic text is deferred. */
type Letters<S extends string, N extends readonly unknown[] = []> = N['length'] extends 128
  ? 'deferred'
  : S extends `${infer C}${infer R}`
    ? C extends AsciiLetter
      ? R extends ''
        ? true
        : Letters<R, [...N, unknown]>
      : false
    : false;
/** A letters-only head before the first separator must be an allowed suboption name. */
type AlphaPrefix<
  S extends string,
  Sep extends string,
  Allowed extends string,
> = Dynamic<S> extends true
  ? true
  : S extends `${infer Head}${Sep}${string}`
    ? Letters<Head> extends false
      ? true
      : Letters<Head> extends 'deferred'
        ? true
        : Head extends Allowed
          ? true
          : false
    : true;
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
/** Go's unicode.IsSpace, which strings.TrimSpace removes from a git-lfs byte unit. */
type GoSpace =
  | '\t'
  | '\n'
  | '\v'
  | '\f'
  | '\r'
  | ' '
  | '\u0085'
  | '\u00a0'
  | '\u1680'
  | '\u2000'
  | '\u2001'
  | '\u2002'
  | '\u2003'
  | '\u2004'
  | '\u2005'
  | '\u2006'
  | '\u2007'
  | '\u2008'
  | '\u2009'
  | '\u200a'
  | '\u2028'
  | '\u2029'
  | '\u202f'
  | '\u205f'
  | '\u3000';
export type TrimGo<S extends string> = S extends `${GoSpace}${infer R}`
  ? TrimGo<R>
  : S extends `${infer R}${GoSpace}`
    ? TrimGo<R>
    : S;
/**
 * For each git-lfs byte unit, the least integer N whose float64 value times the unit reaches 2^64
 * (so ParseBytes refuses it), and N - 1.
 */
type ByteUnitLimits = {
  '': ['18446744073709550592', '18446744073709550591'];
  b: ['18446744073709550592', '18446744073709550591'];
  kb: ['18446744073709550', '18446744073709549'];
  mb: ['18446744073710', '18446744073709'];
  gb: ['18446744074', '18446744073'];
  tb: ['18446745', '18446744'];
  pb: ['18447', '18446'];
  kib: ['18014398509481983', '18014398509481982'];
  mib: ['17592186044416', '17592186044415'];
  gib: ['17179869184', '17179869183'];
  tib: ['16777216', '16777215'];
  pib: ['16384', '16383'];
};
/** Go's simple case mapping lowers U+0130 to a plain i; Lowercase<> uses the full mapping. */
type GoDottedI<S extends string> = S extends `${infer A}\u0130${infer B}`
  ? `${A}i${GoDottedI<B>}`
  : S;
/** Lowercased after Go's strings.TrimSpace, as humanize.ParseByteUnit reads a unit. */
export type ByteUnit<U extends string> = Lowercase<GoDottedI<TrimGo<U>>>;
type WildmatchClass =
  | 'alnum'
  | 'alpha'
  | 'blank'
  | 'cntrl'
  | 'digit'
  | 'graph'
  | 'lower'
  | 'print'
  | 'punct'
  | 'space'
  | 'upper'
  | 'xdigit';
/** wildmatch v2.0.1 slashEscape: a backslash before anything but \[]*?# becomes a slash. */
type SlashEscape<S extends string> = S extends `${infer A}\\${infer R}`
  ? R extends `${infer C}${infer Rest}`
    ? C extends '\\' | '[' | ']' | '*' | '?' | '#'
      ? `${A}\\${C}${SlashEscape<Rest>}`
      : `${A}/${SlashEscape<R>}`
    : `${A}/`
  : S;
/** wildmatch v2.0.1 parseComponent: whether one path component parses without a panic. */
type WildmatchComponent<S extends string> = S extends ''
  ? true
  : S extends `\\${infer R}`
    ? R extends `${infer _C}${infer Rest}`
      ? WildmatchComponent<Rest>
      : false
    : S extends `[${infer R}`
      ? WildmatchGroup<R>
      : S extends `${infer _C}${infer Rest}`
        ? WildmatchComponent<Rest>
        : true;
/** The rest of a character group after its opening bracket. */
type WildmatchGroup<S extends string> = S extends ''
  ? true
  : S extends `[:${infer X}`
    ? X extends `]${string}`
      ? WildmatchGroup<X>
      : X extends `${infer Name}:]${infer Rest}`
        ? Lowercase<GoDottedI<Name>> extends WildmatchClass
          ? WildmatchGroup<Rest>
          : false
        : false
    : S extends `${'-' | '\\'}${infer R}`
      ? R extends `${infer _C}${infer Rest}`
        ? WildmatchGroup<Rest>
        : false
      : S extends `]${infer Rest}`
        ? WildmatchComponent<Rest>
        : S extends `${infer _C}${infer Rest}`
          ? WildmatchGroup<Rest>
          : true;
type WildmatchParts<S extends string> = S extends `${infer A}/${infer B}`
  ? (A extends '**' ? true : WildmatchComponent<A>) extends true
    ? WildmatchParts<B>
    : false
  : S extends '**'
    ? true
    : WildmatchComponent<S>;
/** tools.CleanPaths: trimmed, without one trailing slash or backslash. */
type CleanPattern<S extends string> =
  TrimGo<S> extends `${infer P}/` ? P : TrimGo<S> extends `${infer P}\\` ? P : TrimGo<S>;
/** git-lfs --include and --exclude: every comma-separated pattern parses in wildmatch. */
type WildmatchPatterns<V extends string> = V extends `${infer A},${infer B}`
  ? WildmatchParts<SlashEscape<CleanPattern<A>>> extends true
    ? WildmatchPatterns<B>
    : false
  : WildmatchParts<SlashEscape<CleanPattern<V>>>;
/**
 * filepath.Clean of a relative path: empty and . components go, and a .. drops the one before; a
 * .. with nothing before it climbs out of where it starts ('escape').
 */
type CleanParts<S extends string, Kept extends string[] = []> = S extends `${infer A}/${infer B}`
  ? CleanStep<A, Kept> extends infer Next extends string[]
    ? CleanParts<B, Next>
    : 'escape'
  : CleanStep<S, Kept>;
type CleanStep<A extends string, Kept extends string[]> = A extends '..'
  ? Kept extends [...infer Head extends string[], string]
    ? Head
    : 'escape'
  : A extends '' | '.'
    ? Kept
    : [...Kept, A];
type WildmatchList<K extends string[]> = K extends [
  infer Head extends string,
  ...infer Tail extends string[],
]
  ? (Head extends '**' ? true : WildmatchComponent<Head>) extends true
    ? WildmatchList<Tail>
    : false
  : true;
/** git-lfs lfs checkout operand: see lfsCheckoutPattern in scalars.ts. */
type LfsCheckoutPattern<V extends string> = V extends `${string}\\${string}` | `/${string}`
  ? true
  : (V extends `${infer C}:${string}` ? (C extends AsciiByte ? true : false) : false) extends true
    ? true
    : CleanParts<V> extends infer K extends string[]
      ? WildmatchList<K>
      : true;
/** A field of a pflag CSV value outside quotes: it must not hold a double quote. */
type CsvUnquoted<S extends string, Word extends boolean> = S extends `${infer F},${infer Rest}`
  ? F extends `${string}"${string}`
    ? false
    : Word extends true
      ? F extends `-${string}`
        ? false
        : CsvFields<Rest, Word>
      : CsvFields<Rest, Word>
  : S extends `${string}"${string}`
    ? false
    : Word extends true
      ? S extends `-${string}`
        ? false
        : true
      : true;
/** The rest of a quoted field: doubled quotes, then a quote before a comma or the end. */
type CsvQuoted<S extends string, Word extends boolean> = S extends `${string}"${infer B}`
  ? B extends `"${infer C}`
    ? CsvQuoted<C, Word>
    : B extends ''
      ? true
      : B extends `,${infer Rest}`
        ? CsvFields<Rest, Word>
        : false
  : false;
/**
 * Go's encoding/csv over one line without line ends; Word also refuses a field that starts with
 * a dash (pflag-csv and lfs-migrate-ref-list-word).
 */
type CsvFields<S extends string, Word extends boolean> = S extends `"${infer R}`
  ? Word extends true
    ? R extends `-${string}`
      ? false
      : CsvQuoted<R, Word>
    : CsvQuoted<R, Word>
  : CsvUnquoted<S, Word>;
/** pflag-csv defers line ends to the runtime; the ref list policy refuses them. */
type PflagCsv<V extends string, Word extends boolean> = V extends `${string}${'\r' | '\n'}${string}`
  ? Word extends true
    ? false
    : true
  : V extends ''
    ? true
    : CsvFields<V, Word>;
type NumberRun<S extends string, Run extends string = ''> = S extends `${infer C}${infer R}`
  ? C extends Digit | '.' | ','
    ? NumberRun<R, `${Run}${C}`>
    : [Run, S]
  : [Run, ''];
type WithoutCommas<S extends string> = S extends `${infer A},${infer B}`
  ? WithoutCommas<`${A}${B}`>
  : S;
type Digits<S extends string> = S extends `${Digit}${infer R}`
  ? R extends ''
    ? true
    : Digits<R>
  : false;
type WithoutLeadingZeros<S extends string> = S extends `0${infer R}` ? WithoutLeadingZeros<R> : S;
type Length<S extends string, N extends readonly unknown[] = []> = S extends `${string}${infer R}`
  ? Length<R, readonly [...N, 0]>
  : N['length'];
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
type SameLengthBelow<A extends string, B extends string> = A extends `${infer X}${infer ARest}`
  ? B extends `${infer Y extends keyof DigitsBelow}${infer BRest}`
    ? X extends Y
      ? SameLengthBelow<ARest, BRest>
      : X extends DigitsBelow[Y]
        ? true
        : false
    : false
  : false;
/** Whether the decimal digits A (without leading zeros) name a smaller number than B. */
type Below<A extends string, B extends string> = Length<A> extends Length<B>
  ? SameLengthBelow<A, B>
  : Shorter<A, B>;
type Shorter<A extends string, B extends string> = A extends `${string}${infer ARest}`
  ? B extends `${string}${infer BRest}`
    ? Shorter<ARest, BRest>
    : false
  : true;
/**
 * git-lfs humanize.ParseBytes over a literal: strconv.ParseFloat over the leading digits, dots
 * and commas, a known unit and a product below 2^64. A non-ASCII digit lands in the unit and
 * fails. With a fraction and the integer part just below the limit, the runtime check decides.
 */
type LfsBytes<S extends string> =
  NumberRun<S> extends [infer Run extends string, infer Rest extends string]
    ? ByteUnit<Rest> extends infer U extends keyof ByteUnitLimits
      ? WithoutCommas<Run> extends infer D extends string
        ? D extends ''
          ? true
          : D extends `${infer I}.${infer F}`
            ? (I extends '' ? true : Digits<I>) extends true
              ? (F extends '' ? (I extends '' ? false : true) : Digits<F>) extends true
                ? F extends ''
                  ? Below<WithoutLeadingZeros<I>, ByteUnitLimits[U][0]>
                  : Below<WithoutLeadingZeros<I>, ByteUnitLimits[U][1]> extends true
                    ? true
                    : WithoutLeadingZeros<I> extends ByteUnitLimits[U][1]
                      ? true
                      : false
                : false
              : false
            : Digits<D> extends true
              ? Below<WithoutLeadingZeros<D>, ByteUnitLimits[U][0]>
              : false
        : false
      : false
    : false;
/** A literal byte size that ParseBytes reads as at least one byte; undecided values count too. */
export type LfsBytesPositive<S extends string> =
  LfsBytes<S> extends true
    ? NumberRun<S> extends [infer Run extends string, string]
      ? WithoutCommas<Run> extends `${infer I}.${infer F}`
        ? WithoutLeadingZeros<I> extends ''
          ? F extends `${string}${Exclude<Digit, '0'>}${string}`
            ? 'unknown'
            : false
          : true
        : WithoutLeadingZeros<WithoutCommas<Run>> extends ''
          ? false
          : true
      : false
    : false;
type Parsed<V, P extends StringCallbackParser> = V extends string
  ? V extends object
    ? true
    : Profile<P> extends { kind: 'byte-character' }
      ? ByteCharacter<V>
      : Profile<P> extends { kind: 'lfs-bytes' }
        ? Dynamic<V> extends true
          ? true
          : LfsBytes<V>
        : Profile<P> extends { kind: 'lfs-wildmatch-patterns' }
          ? Dynamic<V> extends true
            ? true
            : WildmatchPatterns<V>
          : Profile<P> extends { kind: 'lfs-checkout-pattern' }
            ? Dynamic<V> extends true
              ? true
              : LfsCheckoutPattern<V>
            : Profile<P> extends { kind: 'pflag-csv' | 'lfs-migrate-ref-list-word' }
              ? Dynamic<V> extends true
                ? true
                : PflagCsv<V, Profile<P> extends { kind: 'pflag-csv' } ? false : true>
              : Profile<P> extends { kind: 'lfs-byte-unit' }
                ? Dynamic<V> extends true
                  ? true
                  : ByteUnit<V> extends keyof ByteUnitLimits
                    ? true
                    : false
                : Profile<P> extends { kind: 'token-list' }
                  ? Projected<V, P> extends { valid: infer Valid }
                    ? Valid
                    : false
                  : Profile<P> extends {
                        kind: 'choice';
                        exact: readonly (infer E)[];
                        prefixes: readonly (infer Prefix extends string)[];
                      }
                    ? V extends
                        | E
                        | `${Prefix}${string}`
                        | (Profile<P> extends { allowEmpty: true } ? '' : never)
                      ? true
                      : Dynamic<V>
                    : Profile<P> extends {
                          kind: 'text';
                          blank: infer Blank extends string;
                          forbiddenFirst: infer First extends string;
                          forbidden: infer Forbidden extends string;
                        }
                      ? TextValue<V, Blank, First, Forbidden>
                      : Profile<P> extends {
                            kind: 'first-separator';
                            separator: infer Sep extends string;
                            allowUnseparated: infer Optional extends boolean;
                          }
                        ? Pair<V, Sep, Optional>
                        : Profile<P> extends {
                              kind: 'alpha-prefix';
                              separator: infer Sep extends string;
                              allowed: readonly (infer Allowed extends string)[];
                            }
                          ? AlphaPrefix<V, Sep, Allowed>
                          : Profile<P> extends {
                                kind: 'rename-score';
                                parts: infer Parts extends 1 | 2;
                              }
                            ? ScoreText<V, Parts>
                            : Profile<P> extends {
                                  kind: 'character-set';
                                  characters: infer Characters extends string;
                                }
                              ? CharacterSetText<V, Characters>
                              : Profile<P> extends { kind: 'resetting-token-list' }
                                ? Dynamic<V> extends true
                                  ? true
                                  : ResetTokenList<V, Profile<P>>
                                : Profile<P> extends {
                                      kind: 'trailing-token-list';
                                      separator: infer Separator extends string;
                                      exact: readonly (infer Exact extends string)[];
                                    }
                                  ? Dynamic<V> extends true
                                    ? true
                                    : TrailingTokenList<V, Separator, Exact>
                                  : Profile<P> extends {
                                        kind: 'dirstat-params';
                                        separator: infer Separator extends string;
                                        exact: readonly (infer Exact extends string)[];
                                      }
                                    ? Dynamic<V> extends true
                                      ? true
                                      : V extends ''
                                        ? true
                                        : DirstatTokens<V, Separator, Exact>
                                    : false
  : V extends true
    ? Profile<P> extends { kind: 'rename-score' | 'dirstat-params' }
      ? true
      : false
    : V extends number
      ? Profile<P> extends { kind: 'lfs-bytes' }
        ? number extends V
          ? true
          : LfsBytes<`${V}`>
        : false
      : false;
export type StringCallbackLiteral<V, P extends StringCallbackParser> = false extends Parsed<V, P>
  ? false
  : true;
