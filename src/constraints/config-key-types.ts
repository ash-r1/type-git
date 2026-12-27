type KeyAlpha =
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
type KeyLetter = KeyAlpha | Uppercase<KeyAlpha>;
type KeyCharacter = KeyLetter | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '-';
/** Four characters per step, so a long name stays within the recursion limit. */
type KeyWord<S extends string> = S extends `${infer A}${infer B}${infer C}${infer D}${infer R}`
  ? [A | B | C | D] extends [KeyCharacter]
    ? KeyWord<R>
    : false
  : S extends ''
    ? true
    : S extends `${infer C}${infer R}`
      ? C extends KeyCharacter
        ? KeyWord<R>
        : false
      : false;
type LastSegment<S extends string> = S extends `${string}.${infer R}` ? LastSegment<R> : S;
/**
 * Literal form of config-parameters.ts:canonicalConfigKey (config.c git_config_parse_key): a
 * section and a nonempty variable of ASCII alphanumerics and '-', a variable that starts with a
 * letter, and a subsection between the first and last dot without a newline. The section may be
 * empty only when a later dot ends a subsection ("..name" is section "" and subsection "").
 */
export type ConfigKeyLiteral<V> = V extends string
  ? {} extends Record<V, unknown>
    ? true // Nonliteral templates and dynamic strings remain runtime inputs.
    : V extends `${string}\n${string}`
      ? false
      : V extends `${infer Section}.${infer Rest}`
        ? Section extends ''
          ? Rest extends `${string}.${string}`
            ? LastSegment<Rest> extends `${KeyLetter}${infer Tail}`
              ? KeyWord<Tail>
              : false
            : false
          : KeyWord<Section> extends true
            ? LastSegment<Rest> extends `${KeyLetter}${infer Tail}`
              ? KeyWord<Tail>
              : false
            : false
        : false
  : false;
/**
 * Literal form of config-values.ts:validConfigSectionName (config.c section_name_is_ok): a
 * nonempty name whose part before the first dot holds only ASCII alphanumerics and '-'.
 */
export type ConfigSectionNameLiteral<V> = V extends string
  ? {} extends Record<V, unknown>
    ? true // Nonliteral templates and dynamic strings remain runtime inputs.
    : V extends ''
      ? false
      : KeyWord<V extends `${infer Head}.${string}` ? Head : V>
  : false;
type SchemeCharacter = KeyCharacter | '+' | '.';
type SchemeWord<S extends string> = S extends ''
  ? true
  : S extends `${infer C}${infer R}`
    ? C extends SchemeCharacter
      ? SchemeWord<R>
      : false
    : false;
/** The authority: the text before the first '/', '?' or '#'. */
type Authority<S extends string, Out extends string = ''> = S extends `${infer C}${infer R}`
  ? C extends '/' | '?' | '#'
    ? Out
    : Authority<R, `${Out}${C}`>
  : Out;
type HostPart<A extends string> = A extends `${string}@${infer Host}` ? Host : A;
/**
 * The prefix of config-values.ts:validConfigUrl (urlmatch.c url_normalize) that a literal type can
 * check cheaply: a scheme of an ASCII letter then letters, digits, '+', '.' or '-', then "://", and
 * a host unless the scheme is file. Escapes, host characters, the port and the path are checked at
 * runtime.
 */
export type ConfigUrlLiteral<V> = V extends string
  ? {} extends Record<V, unknown>
    ? true // Nonliteral templates and dynamic strings remain runtime inputs.
    : V extends `${infer Scheme}:${infer Rest}`
      ? Scheme extends `${KeyLetter}${infer SchemeTail}`
        ? SchemeWord<SchemeTail> extends true
          ? Rest extends `//${infer Tail}`
            ? Lowercase<Scheme> extends 'file'
              ? true
              : HostPart<Authority<Tail>> extends '' | `:${string}`
                ? false
                : true
            : false
          : false
        : false
      : false
  : false;
