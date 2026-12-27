import type { AsciiLower } from './ascii-types.js';

type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type Hex = Digit | 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
type Digits<S extends string> = S extends ''
  ? true
  : S extends `${Digit}${infer R}`
    ? Digits<R>
    : false;
type AnsiColor = 'black' | 'red' | 'green' | 'yellow' | 'blue' | 'magenta' | 'cyan' | 'white';
type Attribute = 'bold' | 'dim' | 'italic' | 'ul' | 'blink' | 'reverse' | 'strike';
/** git-compat-util sane_ctype isspace, which splits the words of a color. */
type GitSpace = ' ' | '\t' | '\n' | '\r';

type HexLength<S extends string, N extends Count = []> = S extends ''
  ? N['length']
  : N['length'] extends 6
    ? 0
    : S extends `${Hex}${infer R}`
      ? HexLength<R, readonly [...N, 0]>
      : 0;
type StripZeros<S extends string> = S extends `0${infer R}` ? StripZeros<R> : S;
/** strtol over the whole word: libc space (VT and FF remain inside a word), a sign, digits. */
type ColorNumber<W extends string> = W extends `${'\v' | '\f'}${infer R}`
  ? ColorNumber<R>
  : W extends `-${infer D}`
    ? D extends ''
      ? false
      : Digits<D> extends true
        ? StripZeros<D> extends '' | '1'
          ? true
          : false
        : false
    : (W extends `+${infer D}` ? D : W) extends infer D extends string
      ? D extends ''
        ? false
        : Digits<D> extends true
          ? StripZeros<D> extends
              | ''
              | Digit
              | `${Exclude<Digit, '0'>}${Digit}`
              | `1${Digit}${Digit}`
              | `2${'0' | '1' | '2' | '3' | '4'}${Digit}`
              | `25${'0' | '1' | '2' | '3' | '4' | '5'}`
            ? true
            : false
          : false
      : false;
/** color.c parse_color: normal, default, #rgb or #rrggbb, an ANSI name (bright prefix), -1..255. */
type ColorWord<W extends string> =
  AsciiLower<W> extends 'normal' | 'default' | AnsiColor | `bright${AnsiColor}`
    ? true
    : W extends `#${infer H}`
      ? HexLength<H> extends 3 | 6
        ? true
        : false
      : ColorNumber<W>;
/** color.c parse_attr: case-sensitive, optionally negated by "no" or "no-". */
type AttributeWord<W extends string> = W extends Attribute | `no${Attribute}` | `no-${Attribute}`
  ? true
  : false;
type Count = readonly unknown[];
type Word<W extends string, N extends Count> = W extends ''
  ? N
  : AsciiLower<W> extends 'reset'
    ? N
    : ColorWord<W> extends true
      ? N['length'] extends 2
        ? 'invalid'
        : readonly [...N, 0]
      : AttributeWord<W> extends true
        ? N
        : 'invalid';
type Scan<S extends string, W extends string, N extends Count> = S extends `${infer C}${infer R}`
  ? C extends GitSpace
    ? Word<W, N> extends infer M extends Count
      ? Scan<R, '', M>
      : false
    : Scan<R, `${W}${C}`, N>
  : Word<W, N> extends Count
    ? true
    : false;
/**
 * Literal form of ref-format.ts:validGitColor (color.c color_parse_mem): words separated by Git
 * spaces, each "reset", a color (at most two: foreground and background) or an attribute.
 */
export type GitColorLiteral<V> = V extends string
  ? {} extends Record<V, unknown>
    ? true // Nonliteral templates and dynamic strings remain runtime inputs.
    : Scan<V, '', readonly []>
  : false;
