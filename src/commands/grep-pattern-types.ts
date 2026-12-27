/**
 * Literal form of grep-pattern-expression.ts for the strict types: the pattern expression that
 * grep.c:compile_grep_patterns compiles and the empty words cmd_grep refuses among the revisions
 * and paths. Argument lists the types cannot read exactly (non-literal flags, help, -f, a max count
 * or --end-of-options, and union tokens) are left to the runtime check.
 */
type Item = 'pattern' | 'open' | 'close' | 'and' | 'not';
type Err = { ok: false };
type Ok<Built extends boolean, Rest extends readonly Item[]> = {
  ok: true;
  built: Built;
  rest: Rest;
};

type ItemOf<K> = K extends 'patterns'
  ? 'pattern'
  : K extends '('
    ? 'open'
    : K extends ')'
      ? 'close'
      : K extends 'and'
        ? 'and'
        : K extends 'not'
          ? 'not'
          : never;
type IsUnion<T, U = T> = T extends unknown ? ([U] extends [T] ? false : true) : never;

type Deferred<Exit, A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? true extends IsUnion<H>
    ? true // A union token is read by each member; the runtime check decides.
    : [H] extends [{ operand: unknown }]
      ? Deferred<Exit, R>
      : [H] extends [readonly [infer F, ...unknown[]]]
        ? [F] extends [string]
          ? string extends F
            ? true
            : true extends IsUnion<F>
              ? true
              : [F] extends [Exit | '--end-of-options']
                ? true
                : Deferred<Exit, R>
          : true
        : true
  : false;
/** The -e, parenthesis, --and and --not items in argv order. */
type Items<O, A extends readonly unknown[], Out extends readonly Item[] = []> = A extends readonly [
  infer H,
  ...infer R,
]
  ? H extends readonly [infer F, ...unknown[]]
    ? F extends keyof O
      ? O[F] extends { key: infer K }
        ? [ItemOf<K>] extends [never]
          ? Items<O, R, Out>
          : Items<O, R, readonly [...Out, ItemOf<K>]>
        : Items<O, R, Out>
      : Items<O, R, Out>
    : Items<O, R, Out>
  : Out;

type Atom<I extends readonly Item[]> = I extends readonly ['pattern', ...infer R extends Item[]]
  ? Ok<true, R>
  : I extends readonly ['open', ...infer R extends Item[]]
    ? Or<R> extends Ok<infer B, infer R2>
      ? R2 extends readonly ['close', ...infer R3 extends Item[]]
        ? Ok<B, R3>
        : Err
      : Err
    : Ok<false, I>;
type Not<I extends readonly Item[]> = I extends readonly ['not', ...infer R extends Item[]]
  ? R extends readonly []
    ? Err
    : Not<R> extends Ok<true, infer R2>
      ? Ok<true, R2>
      : Err
  : Atom<I>;
type And<I extends readonly Item[]> =
  Not<I> extends Ok<infer L, infer R>
    ? R extends readonly ['and', ...infer R2 extends Item[]]
      ? L extends false
        ? Err
        : R2 extends readonly []
          ? Err
          : And<R2> extends Ok<true, infer R3>
            ? Ok<true, R3>
            : Err
      : Ok<L, R>
    : Err;
type Or<I extends readonly Item[]> =
  And<I> extends Ok<infer L, infer R>
    ? L extends true
      ? R extends readonly []
        ? Ok<L, R>
        : R extends readonly ['close', ...Item[]]
          ? Ok<L, R>
          : Or<R> extends Ok<true, infer R2>
            ? Ok<true, R2>
            : Err
      : Ok<L, R>
    : Err;
/** Whether compile_grep_patterns dies on a nonempty pattern list. */
type ExpressionRefused<I extends readonly Item[]> = I extends readonly []
  ? false
  : Or<I> extends Ok<boolean, readonly []>
    ? false
    : true;

type Operands<
  A extends readonly unknown[],
  Out extends readonly unknown[] = [],
> = A extends readonly [infer H, ...infer R]
  ? H extends { operand: infer V }
    ? Operands<R, readonly [...Out, V]>
    : Operands<R, Out>
  : Out;
type HasEmpty<W extends readonly unknown[]> = W extends readonly [infer H, ...infer R]
  ? [H] extends ['']
    ? true
    : HasEmpty<R>
  : false;
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
type Digits<S extends string> = S extends ''
  ? true
  : S extends `${Digit}${infer R}`
    ? Digits<R>
    : false;
/** A max count the types can read as a positive decimal, which leaves the expression compiled. */
type PositiveCount<V> = V extends number | string
  ? `${V}` extends `${Exclude<Digit, '0'>}${infer R}`
    ? Digits<R>
    : false
  : false;
/** Whether -f or a max count that may be zero leaves the expression to Git. */
type ExpressionDeferred<O, A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly [infer F, ...infer Values]
    ? F extends keyof O
      ? O[F] extends { key: 'pattern-files' }
        ? true
        : O[F] extends { key: 'max-count' }
          ? Values extends readonly [infer V]
            ? PositiveCount<V> extends true
              ? ExpressionDeferred<O, R>
              : true
            : true
          : ExpressionDeferred<O, R>
      : ExpressionDeferred<O, R>
    : ExpressionDeferred<O, R>
  : false;
type AfterFirst<W extends readonly unknown[]> = W extends readonly [unknown, ...infer Rest]
  ? Rest
  : readonly [];

/**
 * Whether git grep refuses the literal argument list: a malformed pattern expression, or an empty
 * word after the pattern (an empty revision or pathspec). With no -e, parentheses, --and or --not,
 * the first operand is the pattern; with -f alone it may be, so both readings must refuse. A union
 * of argument lists is read one list at a time, and one refused list refuses the union.
 */
export type GrepArgumentsRefused<O, Exit, A extends readonly unknown[]> = true extends (
  A extends unknown
    ? ListRefused<O, Exit, A>
    : never
)
  ? true
  : false;
type ListRefused<O, Exit, A extends readonly unknown[]> = number extends A['length']
  ? false
  : Deferred<Exit, A> extends true
    ? false
    : Items<O, A> extends infer I extends readonly Item[]
      ? // -f adds the file's lines to the expression, and a zero max count returns before it is
        // compiled; the other items still decide whether the first operand is the pattern.
        (ExpressionDeferred<O, A> extends true ? false : ExpressionRefused<I>) extends true
        ? true
        : HasEmpty<I extends readonly [] ? AfterFirst<Operands<A>> : Operands<A>>
      : false;

/** The operand words, with each "--" marked as typed (["--"]) or as an operand word. */
type Words<A extends readonly unknown[], Out extends readonly unknown[] = []> = A extends readonly [
  infer H,
  ...infer R,
]
  ? H extends readonly ['--']
    ? Words<R, readonly [...Out, 'typed']>
    : H extends { operand: infer V }
      ? Words<R, readonly [...Out, [V] extends ['--'] ? 'word' : 'other']>
      : Words<R, Out>
  : Out;
type FirstDashDashIsWord<W extends readonly unknown[]> = W extends readonly [infer H, ...infer R]
  ? H extends 'word'
    ? true
    : H extends 'typed'
      ? false
      : FirstDashDashIsWord<R>
  : false;
/**
 * Whether cmd_grep takes a "--" operand word as its revision/path separator: it skips a "--"
 * before a positional pattern, takes the next word as the pattern, and the first later "--"
 * separates revisions from paths.
 */
type SeparatorWordRefused<
  W extends readonly unknown[],
  Positional extends boolean,
> = Positional extends true
  ? FirstDashDashIsWord<AfterFirst<W extends readonly ['typed' | 'word', ...infer R] ? R : W>>
  : FirstDashDashIsWord<W>;
type HasPatternFile<O, A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly [infer F, ...unknown[]]
    ? F extends keyof O
      ? O[F] extends { key: 'pattern-files' }
        ? true
        : HasPatternFile<O, R>
      : HasPatternFile<O, R>
    : HasPatternFile<O, R>
  : false;
/** A union or non-literal token, or a parser exit, leaves the list to the runtime check. */
type MarkerListDeferred<Exit, A extends readonly unknown[]> = A extends readonly [
  infer H,
  ...infer R,
]
  ? true extends IsUnion<H>
    ? true
    : [H] extends [readonly [infer F, ...unknown[]]]
      ? [F] extends [string]
        ? string extends F
          ? true
          : true extends IsUnion<F>
            ? true
            : [F] extends [Exit]
              ? true
              : MarkerListDeferred<Exit, R>
        : true
      : MarkerListDeferred<Exit, R>
  : false;

/**
 * After --end-of-options, the "--" that cmd_grep reads as its revision/path separator must be the
 * typed ["--"]: a "--" operand word there is refused, as the runtime does. With -f alone the first
 * operand may be the pattern, so both readings must refuse.
 */
export type GrepMarkerSeparatorRefused<O, Exit, A extends readonly unknown[]> = true extends (
  A extends unknown
    ? number extends A['length']
      ? false
      : MarkerListDeferred<Exit, A> extends true
        ? false
        : Items<O, A> extends readonly []
          ? HasPatternFile<O, A> extends true
            ? true extends SeparatorWordRefused<Words<A>, true>
              ? SeparatorWordRefused<Words<A>, false>
              : false
            : SeparatorWordRefused<Words<A>, true>
          : SeparatorWordRefused<Words<A>, false>
    : never
)
  ? true
  : false;
