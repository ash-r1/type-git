/** strtol(base 10) on `text`: the consumed length and the sign/zero of the value, or none. */
function strtol(text: string): { length: number; negative: boolean; zero: boolean } | undefined {
  const match = /^[ \t\n\v\f\r]*([+-]?)([0-9]+)/.exec(text);
  if (!match) {
    return undefined;
  }
  const zero = !/[1-9]/.test(match[2]!);
  return { length: match[0].length, negative: match[1] === '-' && !zero, zero };
}

/**
 * Scan one location of a blame -L value as line-range.c:parse_loc does, returning the rest of the
 * text, `false` for a refusal decided by the text alone, or `undefined` when Git's scan would read
 * past the end of the word (a trailing backslash inside /regex/).
 */
function scanLocation(spec: string, end: boolean): string | false | undefined {
  if (end && (spec.startsWith('+') || spec.startsWith('-'))) {
    const parsed = strtol(spec.slice(1));
    if (parsed) {
      // A zero length is "-L invalid empty range".
      return parsed.zero ? false : spec.slice(1 + parsed.length);
    }
    return spec;
  }
  const parsed = strtol(spec);
  if (parsed) {
    // Only a positive line number is accepted ("-L invalid line number").
    return parsed.zero || parsed.negative ? false : spec.slice(parsed.length);
  }
  // A start location may begin with '^' (search from the start of the file); parse_loc has
  // already consumed it when the rest is not a regular expression.
  const body = !end && spec.startsWith('^') ? spec.slice(1) : spec;
  if (!body.startsWith('/')) {
    return body;
  }
  for (let index = 1; index < body.length; index += 1) {
    if (body[index] === '\\') {
      if (index + 1 >= body.length) {
        return undefined;
      }
      index += 1;
    } else if (body[index] === '/') {
      // Whether the regular expression compiles and matches depends on the C library and the
      // file content; the syntax around it is complete.
      return body.slice(index + 1);
    }
  }
  return body;
}

/**
 * Check a blame -L value against the argv-decided part of line-range.c:parse_range_arg: the
 * <start>[,<end>] or [^]:<funcname> syntax, positive line numbers and nonzero relative lengths.
 * Regex compilation, matches and the file length are decided by Git from the file content.
 */
export function validBlameLineRange(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  if (value.startsWith(':') || value.startsWith('^:')) {
    const pattern = value.slice(value.indexOf(':') + 1);
    let index = 0;
    while (index < pattern.length && pattern[index] !== ':') {
      index += pattern[index] === '\\' && index + 1 < pattern.length ? 2 : 1;
    }
    // An empty name, or anything after a closing ':', is a usage error in blame.
    return index > 0 && index === pattern.length;
  }
  const first = scanLocation(value, false);
  if (first === undefined) {
    return true;
  }
  if (first === false) {
    return false;
  }
  if (!first.startsWith(',')) {
    return first === '';
  }
  const second = scanLocation(first.slice(1), true);
  return second === undefined || second === '';
}

type White = ' ' | '\t' | '\r' | '\n' | '\v' | '\f';
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type Deferred = { deferred: true };
type Digits<
  S extends string,
  Negative extends boolean,
  Zero extends boolean = true,
  Seen extends boolean = false,
  N extends readonly unknown[] = [],
> = string extends S
  ? Deferred
  : N['length'] extends 128
    ? Deferred
    : S extends `${infer C}${infer R}`
      ? C extends Digit
        ? Digits<R, Negative, C extends '0' ? Zero : false, true, readonly [...N, 0]>
        : Seen extends true
          ? { negative: Negative; zero: Zero; rest: S }
          : { none: true }
      : Seen extends true
        ? { negative: Negative; zero: Zero; rest: '' }
        : { none: true };
type Prefix<S extends string, N extends readonly unknown[] = []> = string extends S
  ? Deferred
  : N['length'] extends 128
    ? Deferred
    : S extends `${White}${infer R}`
      ? Prefix<R, readonly [...N, 0]>
      : S extends `-${infer R}`
        ? Digits<R, true>
        : S extends `+${infer R}`
          ? Digits<R, false>
          : Digits<S, false>;
type End<P, Relative extends boolean> = P extends { zero: true }
  ? false
  : Relative extends false
    ? P extends { negative: true }
      ? false
      : true
    : true;
type Tail<S extends string> = S extends `,${infer E}`
  ? E extends `+${infer R}` | `-${infer R}`
    ? End<Prefix<R>, true>
    : End<Prefix<E>, false>
  : true;
type Parsed<S extends string> = string extends S
  ? true
  : `${number}` extends S
    ? true
    : `${bigint}` extends S
      ? true
      : Prefix<S> extends infer P
        ? P extends { deferred: true }
          ? true
          : P extends { negative: true } | { zero: true }
            ? false
            : P extends { rest: infer R extends string }
              ? Tail<R>
              : Tail<S>
        : true;
/** Reject every known invalid alternative; dynamic or compiler-budget-exceeding text defers to Git. */
export type BlameLineRangeLiteral<V> = [V] extends [string]
  ? false extends (V extends string ? Parsed<V> : false)
    ? false
    : true
  : false;
