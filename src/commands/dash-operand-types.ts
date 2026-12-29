/**
 * Literal form of the runtime refusal of an operand object that starts with a dash before the
 * option parser stops ("Use an explicit ["--"] separator before an operand starting with a
 * dash"): Git would read the word as an option, so the strict API asks for ["--"] first. The types
 * refuse only argument lists they can read exactly; any other shape is left to the runtime check.
 */
type IsUnion<T, U = T> = T extends unknown ? ([U] extends [T] ? false : true) : never;
type HelpFlag =
  | '-h'
  | '--help'
  | '--help-all'
  | '--git-completion-helper'
  | '--git-completion-helper-all';

type Flags<S, K extends string> = S extends { [P in K]: { flags: readonly (infer F)[] } }
  ? F
  : never;
/** Option words after which the parser may stop, or reads the rest literally. */
type StopFlag<S> =
  | HelpFlag
  | '--'
  | '--end-of-options'
  | Flags<S, 'parserExit'>
  | Flags<S, 'usageExit'>;
/** A help or parser exit anywhere, or a flag the types cannot read, may end parsing first. */
type MayExit<S, A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly [infer F, ...unknown[]]
    ? [F] extends [string]
      ? string extends F
        ? true
        : true extends IsUnion<F>
          ? true
          : [F] extends [HelpFlag | Flags<S, 'parserExit'> | Flags<S, 'usageExit'>]
            ? true
            : MayExit<S, R>
      : true
    : MayExit<S, R>
  : false;
/** A string type that names more than one word: string itself, or a template pattern. */
type Wide<V> = string extends V ? true : {} extends { [K in V & string]: 0 } ? true : false;
type DashWord<V> = V extends `-${string}` ? (V extends '-' ? false : true) : false;
/** A short cluster with h ("-nh") exits with help before Git reads the word as an option. */
type HelpCluster<V> = V extends `--${string}`
  ? false
  : V extends `-${string}h${string}`
    ? true
    : false;
/** Literal operand words that start with a dash, in order. */
type DashOperands<A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends { operand: infer V }
    ? [V] extends [string]
      ? Wide<V> extends true
        ? [V, ...DashOperands<R>]
        : DashWord<V> extends true
          ? [V, ...DashOperands<R>]
          : DashOperands<R>
      : [V, ...DashOperands<R>]
    : DashOperands<R>
  : [];
/** An option value that starts with a dash, or is not a literal, may be read as another word. */
type DashValue<A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly [unknown, ...infer Values]
    ? true extends (
        Values[number] extends infer V
          ? V extends string
            ? Wide<V> extends true
              ? true
              : V extends `-${string}`
                ? true
                : false
            : V extends number | boolean
              ? false
              : true
          : never
      )
      ? true
      : DashValue<R>
    : DashValue<R>
  : false;

type Refused<S, O, A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly [infer F, ...unknown[]]
    ? [F] extends [string]
      ? string extends F
        ? false
        : true extends IsUnion<F>
          ? false
          : [F] extends [StopFlag<S>]
            ? false
            : F extends keyof O
              ? O[F] extends { consumesRest: true } | { separateValue: true }
                ? false // A separate value is the next word, which the types do not follow.
                : Refused<S, O, R>
              : false // Combined short flags and numeric options are left to the runtime.
      : false
    : H extends { operand: infer V }
      ? [V] extends [string]
        ? Wide<V> extends true
          ? false
          : true extends IsUnion<V>
            ? false
            : [V] extends [StopFlag<S>]
              ? false // A boundary or exit word spelled as an operand is read like the option.
              : DashWord<V> extends true
                ? HelpCluster<V> extends true
                  ? false
                  : true
                : S extends { optionParsing: 'stop-at-operand' }
                  ? false
                  : Refused<S, O, R>
        : false
      : false
  : false;

/**
 * Whether the runtime refuses a literal operand starting with a dash that Git's option parser
 * would read as an option: no ["--"] or --end-of-options precedes it, no help or other parser
 * exit appears in the list, and a stop-at-operand parser has not reached its first operand. The
 * types read only the plainest lists: exactly one literal operand starts with a dash, it is not a
 * short cluster with h, and no option value starts with a dash. Any other list is left to the
 * runtime check.
 */
export type DashOperandRefused<S, A extends readonly unknown[]> = number extends A['length']
  ? false
  : DashOperands<A>['length'] extends 1
    ? DashValue<A> extends true
      ? false
      : DashOperandRefusedWalk<S, A>
    : false; // More than one dash word may include an exit; left to the runtime check.
type DashOperandRefusedWalk<S, A extends readonly unknown[]> = MayExit<S, A> extends true
  ? false
  : S extends { optionParsing: 'none' }
    ? false
    : S extends { parserExit: { firstWordExits: readonly (infer W)[] } }
      ? A extends readonly [readonly [W, ...unknown[]] | { operand: W }, ...unknown[]]
        ? false
        : Refused<S, S extends { options: infer O } ? O : never, A>
      : Refused<S, S extends { options: infer O } ? O : never, A>;
