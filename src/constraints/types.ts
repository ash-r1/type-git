import type { ArchiveOutputLiteral } from './archive-types.js';
import type { BlameLineRangeLiteral } from './blame-line-range.js';
import type {
  CommitAuthorLiteral,
  CommitDateLiteral,
  ExpiryDateLiteral,
  IdentLineLiteral,
} from './commit-ident-types.js';
import type {
  ConfigKeyLiteral,
  ConfigSectionNameLiteral,
  ConfigUrlLiteral,
} from './config-key-types.js';
import type { ConfigParameterLiteral } from './config-parameter-types.js';
import type { ConfigParameterParser } from './config-parameters.js';
import type { DepthInitialLiteral } from './depth-types.js';
import type { GitBooleanCallback } from './git-boolean.js';
import type {
  GitBooleanCallbackLiteral,
  GitBooleanLiteral,
  GitBooleanValue,
} from './git-boolean-types.js';
import type { GitColorLiteral } from './git-color-types.js';
import type { GitEnabledLiteral } from './git-enabled-types.js';
import type { GitIntegerLiteral } from './git-integer-types.js';
import type { GitNumericLiteral, GitNumericParser } from './git-numeric-types.js';
import type { TIMESTAMP_DEFAULT } from './git-timestamp.js';
import type { LogLineRangeLiteral } from './log-line-range.js';
import type { Constraint, Predicate } from './model.js';
import type {
  NumberAtLeast,
  NumberAtMost,
  PositiveNumberMatch,
  SafeIntegerAtLeast,
} from './number-types.js';
import type { ObjectFilterLiteral } from './object-filter-types.js';
import type { PushRefspecLiteral } from './push-refspec-types.js';
import type { PushRefspecParser } from './push-refspecs.js';
import type { RefFormatLiteral, RefSortKeyLiteral } from './ref-format-types.js';
import type {
  BisectTermLiteral,
  BranchNameLiteral,
  ForkedPatternLiteral,
  InitialBranchLiteral,
  NotesRefLiteral,
  ReflogSelectorLiteral,
  ReflogWriteOperandsLiteral,
  RefnameOnelevelLiteral,
  TagNameLiteral,
  TagRefnameLiteral,
  UpstreamNameLiteral,
  WorktreeDefaultBranchLiteral,
} from './refname-types.js';
import type {
  ExcludeParentLiteral,
  RevisionBaseLiteral,
  RevisionDefaultLiteral,
} from './revision-base.js';
import type { SparseConeDirectoryLiteral } from './sparse-checkout-types.js';
import type { StringCallbackParser } from './string-callback.js';
import type { LfsBytesPositive, StringCallbackLiteral, TrimGo } from './string-callback-types.js';

type MaybeGitDisabled<V> = V extends unknown
  ? GitEnabledLiteral<V> extends true
    ? never
    : V
  : never;
type MaybeGitEnabled<V> = V extends unknown
  ? GitEnabledLiteral<V> extends false
    ? never
    : V
  : never;
// Distribute over literal alternatives; unknown values remain runtime checks.
type GitDisabledMatch<V, Included extends boolean> = V extends unknown
  ? GitBooleanLiteral<V> extends true
    ? boolean extends GitBooleanValue<V>
      ? V
      : GitBooleanValue<V> extends false
        ? Included extends true
          ? V
          : never
        : Included extends true
          ? never
          : V
    : Included extends true
      ? never
      : V
  : never;
type Inactive<T, K extends keyof T> = { [P in K]?: Extract<T[P], false | undefined> };
type Active<T, K extends keyof T> = { [P in K]-?: Exclude<T[P], false | undefined> };
type Nonempty<V> = V extends readonly unknown[]
  ? V extends readonly []
    ? never
    : number extends V['length']
      ? readonly [V[number], ...V[number][]]
      : V
  : V extends string
    ? Exclude<V, ''>
    : V extends Date
      ? V
      : never;
/** Like Nonempty, but an empty string counts: the convenience API sends it to Git. */
type Sent<V> = V extends readonly unknown[] ? Nonempty<V> : V extends string | Date ? V : never;
type Elements<V> = V extends readonly (infer E)[] ? E : never;
type Membership<
  T,
  K extends keyof T,
  V extends string,
  Included extends boolean,
> = V extends keyof T
  ? Included extends true
    ? { [P in V]-?: Extract<T[P], Elements<T[K]>> }
    : string extends Elements<T[K]>
      ? unknown // Unknown prior values are checked at runtime.
      : { [P in V]?: Exclude<T[P], Elements<T[K]>> | undefined }
  : Included extends true
    ? never
    : unknown;
// Broad runtime values and unions cannot establish that two independent values are equal.
type IsUnion<T, Whole = T> = T extends Whole ? ([Whole] extends [T] ? false : true) : never;
type IsUnknownScalar<V> = string extends V
  ? true
  : number extends V
    ? true
    : boolean extends V
      ? true
      : true extends IsUnion<V>
        ? true
        : [V] extends [string]
          ? {} extends Record<Extract<V, string>, unknown>
            ? true // Template patterns and opaque string keys are not singleton values.
            : false
          : V extends object
            ? true
            : false;
// A member of V whose literal value is not known at compile time.
type IsBroadScalar<V> = V extends unknown ? IsUnknownScalar<V> : never;
type EqualKeys<T, K extends keyof T, V extends string, Included extends boolean> = V extends keyof T
  ? Included extends true
    ? { [P in K]?: (T[P] & T[V]) | undefined }
    : // Two unions of literals may be equal when they share a member; broad values stay runtime.
      true extends IsBroadScalar<T[K]> | IsBroadScalar<T[V]>
      ? unknown
      : { [P in K]?: Exclude<T[P], T[V]> | undefined }
  : unknown;
type InvalidElement<E, Allowed> = E extends unknown
  ? unknown extends E
    ? never
    : E extends string | number | boolean
      ? IsUnknownScalar<E> extends true
        ? never
        : E extends Allowed
          ? never
          : true
      : true
  : never;
type AllowedElements<V, Allowed> = V extends readonly (infer E)[]
  ? [InvalidElement<E, Allowed>] extends [never]
    ? V
    : never
  : never;
// Only a tuple in which one known literal recurs exactly is a repetition; broad values may differ.
type RecursIn<H, R> = R extends readonly [infer F, ...infer Rest]
  ? [F] extends [H]
    ? [H] extends [F]
      ? IsUnknownScalar<H> extends true
        ? RecursIn<H, Rest>
        : true
      : RecursIn<H, Rest>
    : RecursIn<H, Rest>
  : false;
type KnownRepeat<V> = V extends readonly [infer H, ...infer R]
  ? RecursIn<H, R> extends true
    ? true
    : KnownRepeat<R>
  : false;
// A tuple element typed as a union of literals is checked member by member: a refusal applies when
// any member completes it, and a requirement holds only when every member meets it.
// Only word values expand: a union of argument tokens can set several keys together, and checking
// those keys one at a time would refuse combinations that no single token produces.
type UnionElements<V, C extends unknown[] = []> = V extends readonly [infer H, ...infer R]
  ? UnionElements<R, [H] extends [string | number] ? (IsUnion<H> extends true ? [...C, 0] : C) : C>
  : C['length'];
type ExpandUnions<V> = V extends readonly [infer H, ...infer R]
  ? [H] extends [string | number]
    ? SpreadMembers<H, ExpandUnions<R>>
    : [H, ...ExpandUnions<R>]
  : V;
type SpreadMembers<H, R extends readonly unknown[]> = H extends unknown ? [H, ...R] : never;
// One union word expands to one tuple per member, whatever its size. Inputs with more than one
// union word keep the runtime check: the expansion would multiply their members, and bounding that
// product would need a member count, which is itself costly for a large union.
type ExpandFew<V> = UnionElements<V> extends 1 ? ExpandUnions<V> : V;
// True when the element has a known literal member outside Allowed. Each element of a list picks
// its member on its own, so counting such elements decides every combination without expanding.
type KnownOutsideMember<H, Allowed> = H extends unknown
  ? IsUnknownScalar<H> extends true
    ? false
    : [H] extends [Allowed]
      ? false
      : true
  : never;
// True when more than N elements can be known literals outside Allowed, counting from C. Broad
// elements are not counted: the runtime check decides them. A list that is itself a union (one per
// combination of earlier union values) is read position by position, each position taking the
// members of every list, so the lists are not walked one at a time. Lists of one length hold the
// same callbacks at each position.
// Members from different lists may add up across positions, so the count is exact only while N is
// 1, as in every maxOutside rule of the catalogue: one earlier outside position already exceeds it.
type OverOutside<
  V extends readonly unknown[],
  Allowed,
  N extends number,
  C extends unknown[] = [],
  I extends unknown[] = [],
> = I['length'] extends V['length']
  ? false
  : true extends KnownOutsideMember<V[I['length']], Allowed>
    ? C['length'] extends N
      ? true
      : OverOutside<V, Allowed, N, [...C, 0], [...I, 0]>
    : OverOutside<V, Allowed, N, C, [...I, 0]>;
// Lists of different lengths, or of unknown length, stay a runtime check: their positions need not
// hold the same callbacks.
type OverOutsideList<V, Allowed, N extends number, C extends unknown[]> = [V] extends [never]
  ? false
  : [V] extends [readonly unknown[]]
    ? number extends V['length']
      ? false
      : IsUnion<V['length']> extends true
        ? false
        : OverOutside<V, Allowed, N, C>
    : false;
// Only a rule with a withKey is checked here, at each option callback: W holds that callback's
// value, X. The callback adds X to the earlier values, so the earlier list is read only when X can
// be outside; otherwise the count is the one the previous callback already checked. A state without
// a callback value (W is [never]) was checked by the callbacks that built it.
// A rule without a withKey stays a runtime check. The one such rule, for merge -s, repeats the
// callback rule over the final list, and reading that list for every combination of earlier union
// values could exceed the instantiation limit for valid calls.
type MaxOutside<
  T,
  K extends keyof T,
  W extends readonly unknown[],
  Allowed,
  N extends number,
> = W extends readonly [infer X]
  ? [X] extends [never]
    ? unknown
    : true extends KnownOutsideMember<X, Allowed>
      ? N extends 0
        ? never
        : OverOutsideList<Exclude<T[K], undefined>, Allowed, N, [0]> extends true
          ? never
          : unknown
      : unknown
  : unknown;
// Each predicate is decided over the expansions on its own. A rule that put two list predicates on
// the same key would need them decided together; no rule in the catalogue does.
type Decided<K, Included extends boolean> = Included extends true
  ? [K] extends [true]
    ? true
    : false
  : [K] extends [false]
    ? false
    : true;
type RepeatMatch<V, Included extends boolean> = Decided<
  KnownRepeat<ExpandFew<V>>,
  Included
> extends Included
  ? V
  : never;
// Only a known literal word that starts with '-' (not a lone '-') counts; broad words are checked
// at runtime. A union or template counts when any member is such a word, because that value is
// refused.
type KnownOptionWord<V> = V extends readonly [infer H, ...infer R]
  ? true extends OptionWordMember<H>
    ? true
    : KnownOptionWord<R>
  : false;
type OptionWordMember<H> = H extends `-${infer Rest}` ? (Rest extends '' ? false : true) : false;
type OptionWordMatch<V, Included extends boolean> = Decided<
  KnownOptionWord<ExpandFew<V>>,
  Included
> extends Included
  ? V
  : never;
// A ["--"] separator token in a known argument tuple; a wide list counts as having none, so a
// check guarded on it stays a runtime check.
type KnownSeparator<V> = V extends readonly [infer H, ...infer R]
  ? [H] extends [readonly ['--']]
    ? true
    : KnownSeparator<R>
  : false;
type SeparatorMatch<V, Included extends boolean> = Decided<
  KnownSeparator<ExpandFew<V>>,
  Included
> extends Included
  ? V
  : never;
// A known failing revision word (or a bare "..", a path without "--") followed by a known option
// word; broad words stay runtime checks.
type FailBeforeOptionWord<V, P> = V extends readonly [infer H, ...infer R]
  ? [H] extends ['..']
    ? KnownOptionWord<R>
    : RevisionWordStatus<H, P> extends 'fail'
      ? KnownOptionWord<R> extends true
        ? true
        : FailBeforeOptionWord<R, P>
      : FailBeforeOptionWord<R, P>
  : false;
type FailBeforeOptionMatch<V, P, Included extends boolean> = Decided<
  FailBeforeOptionWord<ExpandFew<V>, P>,
  Included
> extends Included
  ? V
  : never;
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
/** True when S is exactly N lowercase hexadecimal digits. */
type HexDigits<S extends string, N extends number, C extends unknown[] = []> = C['length'] extends N
  ? S extends ''
    ? true
    : false
  : S extends `${infer H}${infer R}`
    ? H extends HexDigit
      ? HexDigits<R, N, [...C, unknown]>
      : false
    : false;
/** A known element after the first that is not a SHA-256 object ID; unknown ones pass. */
type KnownNonObjectId<V> = V extends readonly [infer H, ...infer R]
  ? IsUnknownScalar<H> extends true
    ? KnownNonObjectId<R>
    : H extends string
      ? HexDigits<H, 64> extends true
        ? KnownNonObjectId<R>
        : true
      : true
  : false;
// A literal dash word that no ref or object can name (the includesUnresolvableDashWord test);
// broad words stay runtime checks.
// The control characters check_refname_format refuses.
type RefnameControl =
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
// A template member (such as `-${string} y`) can name a word with revision syntax, so only a
// literal member counts.
type UnresolvableDashMember<H> = H extends string
  ? {} extends Record<H, never>
    ? false
    : UnresolvableDashLiteral<H>
  : false;
type UnresolvableDashLiteral<H> = H extends `-${infer Rest}`
  ? Rest extends ''
    ? false
    : H extends `${string}${':' | '{' | '^' | '~' | '..'}${string}`
      ? false
      : H extends
            | `${string}${RefnameControl | ' ' | '\\' | '*' | '?' | '[' | '//' | '/.' | '.lock/'}${string}`
            | `${string}${'/' | '.lock'}`
        ? true
        : false
  : false;
// A union counts when any literal member is such a word; a template or string member never matches.
type KnownUnresolvableDash<V> = V extends readonly [infer H, ...infer R]
  ? true extends UnresolvableDashMember<H>
    ? true
    : KnownUnresolvableDash<R>
  : false;
type UnresolvableDashMatch<V, Included extends boolean> = KnownUnresolvableDash<V> extends Included
  ? V
  : never;

// The tail is taken from each expanded tuple on its own: inferring it from all of them at once
// builds one union of every tail, which overflows for a large union.
type TailNonObjectId<E> = E extends readonly [unknown, ...infer R] ? KnownNonObjectId<R> : false;
type TailObjectIdMatch<V, Included extends boolean> = Decided<
  TailNonObjectId<ExpandFew<V>>,
  Included
> extends Included
  ? V
  : never;
// Only known literal words that do not end with the suffix (or are the suffix alone) count; broad
// words are checked at runtime.
type KnownCountWithoutSuffix<
  V,
  Suffix extends string,
  N extends number,
  Seen extends readonly unknown[] = [],
> = Seen['length'] extends N
  ? true
  : V extends readonly [infer H, ...infer R]
    ? IsUnknownScalar<H> extends true
      ? KnownCountWithoutSuffix<R, Suffix, N, Seen>
      : H extends Suffix
        ? KnownCountWithoutSuffix<R, Suffix, N, [...Seen, H]>
        : H extends `${string}${Suffix}`
          ? KnownCountWithoutSuffix<R, Suffix, N, Seen>
          : KnownCountWithoutSuffix<R, Suffix, N, [...Seen, H]>
    : false;
// Only an array of known literal words proves that none is marked; broad words are checked at
// runtime.
type KnownUnmarked<V, Prefix extends string, Infix extends string> = V extends readonly []
  ? true
  : V extends readonly [infer H, ...infer R]
    ? IsUnknownScalar<H> extends true
      ? false
      : H extends `${Prefix}${string}` | `${string}${Infix}${string}`
        ? false
        : KnownUnmarked<R, Prefix, Infix>
    : false;
// Only known tokens prove that no operand follows an odd number of flag words; a broad or union
// token may be the flag itself. "--" does not end the scan, because a first parse-options pass
// can drop it and leave a later flag word to the revision parser.
type Flip<Odd extends boolean> = Odd extends true ? false : true;
type KnownUntoggled<V, Flag extends string, Odd extends boolean = false> = V extends readonly []
  ? true
  : V extends readonly [infer H, ...infer R]
    ? [H] extends [readonly [infer F, ...unknown[]]]
      ? [F] extends [Flag]
        ? KnownUntoggled<R, Flag, Flip<Odd>>
        : Flag extends F
          ? false
          : KnownUntoggled<R, Flag, Odd>
      : [H] extends [{ operand: infer O }]
        ? [O] extends [Flag]
          ? KnownUntoggled<R, Flag, Flip<Odd>>
          : Flag extends O
            ? false
            : Odd extends true
              ? false
              : KnownUntoggled<R, Flag, Odd>
        : false
    : false;
type UntoggledMatch<V, Flag extends string, Included extends boolean> = Decided<
  KnownUntoggled<ExpandFew<V>, Flag>,
  Included
> extends Included
  ? V
  : never;
type UnmarkedMatch<
  V,
  Prefix extends string,
  Infix extends string,
  Included extends boolean,
> = Decided<KnownUnmarked<ExpandFew<V>, Prefix, Infix>, Included> extends Included ? V : never;
type SuffixCountMatch<
  V,
  Suffix extends string,
  N extends number,
  Included extends boolean,
> = Decided<KnownCountWithoutSuffix<ExpandFew<V>, Suffix, N>, Included> extends Included
  ? V
  : never;
type LengthMatch<V, N extends number, Included extends boolean> = V extends readonly unknown[]
  ? number extends V['length']
    ? V
    : V['length'] extends N
      ? Included extends true
        ? V
        : never
      : Included extends true
        ? never
        : V
  : Included extends true
    ? never
    : V;
type PatternValueStatus<V> = V extends string
  ? '' extends V
    ? string extends V
      ? 'unknown'
      : 'invalid'
    : 'valid'
  : 'invalid';
type MergePatternStatus<A, B> = 'invalid' extends A | B
  ? 'invalid'
  : 'unknown' extends A | B
    ? 'unknown'
    : 'valid';
type OptionValuesStatus<A, F extends string> = A extends readonly [infer H, ...infer R]
  ? MergePatternStatus<
      H extends readonly [infer Name, ...infer Values]
        ? Name extends F
          ? Values extends readonly [infer V, ...unknown[]]
            ? PatternValueStatus<V>
            : number extends Values['length']
              ? 'unknown'
              : 'invalid'
          : F extends Name
            ? 'unknown'
            : 'valid'
        : 'valid',
      OptionValuesStatus<R, F>
    >
  : A extends readonly unknown[]
    ? number extends A['length']
      ? 'unknown'
      : 'valid'
    : 'invalid';
type OptionValuesMatch<A, F extends string, Included extends boolean> = Included extends true
  ? 'invalid' extends OptionValuesStatus<A, F>
    ? never
    : A
  : OptionValuesStatus<A, F> extends 'valid'
    ? never
    : A;
// Approxidate strings stay native-owned; only known normalized numeric states establish a filter.
type TimestampMatch<V, Included extends boolean> = V extends unknown
  ? number extends V
    ? V
    : bigint extends V
      ? V
      : V extends number | bigint
        ? V extends typeof TIMESTAMP_DEFAULT
          ? Included extends true
            ? never
            : V
          : Included extends true
            ? V
            : never
        : Included extends true
          ? never
          : V
  : never;
/** Keep the byte sizes that humanize.ParseBytes may read as at least one byte (or not, if Positive is false). */
type BytesPositiveMatch<V, Positive extends boolean> = V extends unknown
  ? V extends string | number
    ? string extends V
      ? V
      : number extends V
        ? V
        : LfsBytesPositive<`${V}`> extends 'unknown'
          ? V
          : LfsBytesPositive<`${V}`> extends Positive
            ? V
            : never
    : Positive extends true
      ? never
      : V
  : never;
/** Keep the values that hold something besides Go white space (or only that, if Nonblank is false). */
type NonblankMatch<V, Nonblank extends boolean> = V extends unknown
  ? V extends string
    ? string extends V
      ? V
      : (TrimGo<V> extends '' ? false : true) extends Nonblank
        ? V
        : never
    : V extends readonly unknown[]
      ? V
      : Nonblank extends true
        ? never
        : V
  : never;
// A revision word's check result: a wide or mixed word stays a runtime decision.
type RevisionWordStatus<V, P> = [V] extends [string]
  ? string extends V
    ? 'unknown'
    : RevisionWordLiteral<V, P> extends true
      ? 'pass'
      : RevisionWordLiteral<V, P> extends false
        ? 'fail'
        : 'unknown'
  : 'unknown';
type RevisionWordLiteral<V, P> = P extends
  | 'revision-exclude-parent'
  | 'revision-exclude-parent-separated'
  ? ExcludeParentLiteral<V, P extends 'revision-exclude-parent-separated' ? true : false>
  : RevisionBaseLiteral<V, P extends 'revision-base-separated' ? true : false>;
/** Whether a someFails predicate holds for a list type: 'fail' means it holds. */
export type RevisionListStatus<A, P> = A extends readonly [infer H, ...infer R]
  ? RevisionWordStatus<H, P> extends 'fail'
    ? 'fail'
    : RevisionListStatus<R, P> extends infer Rest
      ? Rest extends 'fail'
        ? 'fail'
        : 'unknown' extends RevisionWordStatus<H, P> | Rest
          ? 'unknown'
          : 'pass'
      : never
  : A extends readonly []
    ? 'pass'
    : 'unknown';
type RevisionListMatch<A, P, Included extends boolean> = A extends unknown
  ? RevisionListStatus<A, P> extends 'unknown'
    ? A
    : RevisionListStatus<A, P> extends 'fail'
      ? Included extends true
        ? A
        : never
      : Included extends true
        ? never
        : A
  : never;
type Satisfy<T, P extends Predicate> = P['key'] extends keyof T
  ? P extends { test: 'timestampNotDefault' }
    ? { [K in P['key']]-?: TimestampMatch<T[K], true> }
    : P extends { test: 'gitDisabled' }
      ? { [K in P['key']]-?: GitDisabledMatch<T[K], true> }
      : P extends { test: 'someFails'; parser: infer Q }
        ? { [K in P['key']]-?: RevisionListMatch<T[K], Q, true> }
        : P extends { test: 'failsBeforeOptionWord'; parser: infer Q }
          ? { [K in P['key']]-?: FailBeforeOptionMatch<T[K], Q, true> }
          : P extends { test: 'optionValuesNonempty'; value: infer F extends string }
            ? { [K in P['key']]-?: OptionValuesMatch<T[K], F, true> }
            : P extends { test: 'equalsKey'; valueKey: infer V extends string }
              ? EqualKeys<T, P['key'], V, true>
              : P extends { test: 'lengthEquals'; value: infer N extends number }
                ? { [K in P['key']]-?: LengthMatch<T[K], N, true> }
                : P['test'] extends 'repeated'
                  ? { [K in P['key']]-?: RepeatMatch<T[K], true> }
                  : P['test'] extends 'includesOptionWord'
                    ? { [K in P['key']]-?: OptionWordMatch<T[K], true> }
                    : P['test'] extends 'includesSeparator'
                      ? { [K in P['key']]-?: SeparatorMatch<T[K], true> }
                      : P['test'] extends 'tailIncludesNonObjectId'
                        ? { [K in P['key']]-?: TailObjectIdMatch<T[K], true> }
                        : P['test'] extends 'includesUnresolvableDashWord'
                          ? { [K in P['key']]-?: UnresolvableDashMatch<T[K], true> }
                          : P extends {
                                test: 'countWithoutSuffix';
                                suffix: infer X extends string;
                                atLeast: infer N extends number;
                              }
                            ? { [K in P['key']]-?: SuffixCountMatch<T[K], X, N, true> }
                            : P extends {
                                  test: 'noneMarked';
                                  prefixes: readonly (infer X extends string)[];
                                  infixes: readonly (infer Y extends string)[];
                                }
                              ? { [K in P['key']]-?: UnmarkedMatch<T[K], X, Y, true> }
                              : P extends {
                                    test: 'noOperandAfterOddFlag';
                                    flag: infer F extends string;
                                  }
                                ? { [K in P['key']]-?: UntoggledMatch<T[K], F, true> }
                                : P extends { test: 'includes'; valueKey: infer V extends string }
                                  ? Membership<T, P['key'], V, true>
                                  : P extends { test: 'equals'; value: infer V }
                                    ? { [K in P['key']]-?: Extract<V, T[K]> }
                                    : P extends {
                                          test: 'startsWith';
                                          value: infer V extends string;
                                        }
                                      ? {
                                          [K in P['key']]-?:
                                            | Extract<`${V}${string}`, T[K]>
                                            | Extract<T[K], `${V}${string}`>;
                                        }
                                      : P extends {
                                            test: 'contains';
                                            value: infer V extends string;
                                          }
                                        ? {
                                            [K in P['key']]-?:
                                              | Extract<`${string}${V}${string}`, T[K]>
                                              | Extract<T[K], `${string}${V}${string}`>;
                                          }
                                        : P extends { test: 'notEquals'; value: infer V }
                                          ? { [K in P['key']]?: Exclude<T[K], V> | undefined }
                                          : P['test'] extends 'positive'
                                            ? { [K in P['key']]-?: PositiveNumberMatch<T[K], true> }
                                            : P['test'] extends 'bytesPositive'
                                              ? {
                                                  [K in P['key']]-?: BytesPositiveMatch<T[K], true>;
                                                }
                                              : P['test'] extends 'nonblank'
                                                ? { [K in P['key']]-?: NonblankMatch<T[K], true> }
                                                : P['test'] extends 'gitEnabled'
                                                  ? { [K in P['key']]-?: MaybeGitEnabled<T[K]> }
                                                  : P['test'] extends 'inactive'
                                                    ? Inactive<T, P['key']>
                                                    : P['test'] extends 'nonempty'
                                                      ? { [K in P['key']]-?: Nonempty<T[K]> }
                                                      : P['test'] extends 'sent'
                                                        ? { [K in P['key']]-?: Sent<T[K]> }
                                                        : P['test'] extends 'present'
                                                          ? {
                                                              [K in P['key']]-?: Exclude<
                                                                T[K],
                                                                undefined
                                                              >;
                                                            }
                                                          : Active<T, P['key']>
  : never;
type Reject<T, P extends Predicate> = P['key'] extends keyof T
  ? P extends { test: 'timestampNotDefault' }
    ? { [K in P['key']]?: TimestampMatch<T[K], false> | undefined }
    : P extends { test: 'gitDisabled' }
      ? { [K in P['key']]?: GitDisabledMatch<T[K], false> | undefined }
      : P extends { test: 'someFails'; parser: infer Q }
        ? { [K in P['key']]?: RevisionListMatch<T[K], Q, false> | undefined }
        : P extends { test: 'failsBeforeOptionWord'; parser: infer Q }
          ? { [K in P['key']]?: FailBeforeOptionMatch<T[K], Q, false> | undefined }
          : P extends { test: 'optionValuesNonempty'; value: infer F extends string }
            ? { [K in P['key']]?: OptionValuesMatch<T[K], F, false> | undefined }
            : P extends { test: 'equalsKey'; valueKey: infer V extends string }
              ? EqualKeys<T, P['key'], V, false>
              : P extends { test: 'lengthEquals'; value: infer N extends number }
                ? { [K in P['key']]?: LengthMatch<T[K], N, false> | undefined }
                : P['test'] extends 'repeated'
                  ? { [K in P['key']]?: RepeatMatch<T[K], false> | undefined }
                  : P['test'] extends 'includesOptionWord'
                    ? { [K in P['key']]?: OptionWordMatch<T[K], false> | undefined }
                    : P['test'] extends 'includesSeparator'
                      ? { [K in P['key']]?: SeparatorMatch<T[K], false> | undefined }
                      : P['test'] extends 'tailIncludesNonObjectId'
                        ? { [K in P['key']]?: TailObjectIdMatch<T[K], false> | undefined }
                        : P['test'] extends 'includesUnresolvableDashWord'
                          ? { [K in P['key']]?: UnresolvableDashMatch<T[K], false> | undefined }
                          : P extends {
                                test: 'countWithoutSuffix';
                                suffix: infer X extends string;
                                atLeast: infer N extends number;
                              }
                            ? { [K in P['key']]?: SuffixCountMatch<T[K], X, N, false> | undefined }
                            : P extends {
                                  test: 'noneMarked';
                                  prefixes: readonly (infer X extends string)[];
                                  infixes: readonly (infer Y extends string)[];
                                }
                              ? { [K in P['key']]?: UnmarkedMatch<T[K], X, Y, false> | undefined }
                              : P extends {
                                    test: 'noOperandAfterOddFlag';
                                    flag: infer F extends string;
                                  }
                                ? { [K in P['key']]?: UntoggledMatch<T[K], F, false> | undefined }
                                : P extends { test: 'includes'; valueKey: infer V extends string }
                                  ? Membership<T, P['key'], V, false>
                                  : P extends { test: 'equals'; value: infer V }
                                    ? { [K in P['key']]?: Exclude<T[K], V> | undefined }
                                    : P extends {
                                          test: 'startsWith';
                                          value: infer V extends string;
                                        }
                                      ? {
                                          [K in P['key']]?:
                                            | Exclude<T[K], `${V}${string}`>
                                            | undefined;
                                        }
                                      : P extends {
                                            test: 'contains';
                                            value: infer V extends string;
                                          }
                                        ? {
                                            [K in P['key']]?:
                                              | Exclude<T[K], `${string}${V}${string}`>
                                              | undefined;
                                          }
                                        : P extends { test: 'notEquals'; value: infer V }
                                          ? { [K in P['key']]-?: Extract<V, T[K]> }
                                          : P['test'] extends 'gitEnabled'
                                            ? {
                                                [K in P['key']]?:
                                                  | MaybeGitDisabled<T[K]>
                                                  | undefined;
                                              }
                                            : P['test'] extends 'inactive'
                                              ? Active<T, P['key']>
                                              : P['test'] extends 'present'
                                                ? { [K in P['key']]?: undefined }
                                                : P['test'] extends 'nonzero'
                                                  ? {
                                                      [K in P['key']]?:
                                                        | Extract<0 | false | undefined, T[K]>
                                                        | undefined;
                                                    }
                                                  : P['test'] extends 'nonempty'
                                                    ? {
                                                        [K in P['key']]?:
                                                          | Extract<
                                                              '' | [] | readonly [] | undefined,
                                                              T[K]
                                                            >
                                                          | undefined;
                                                      }
                                                    : P['test'] extends 'sent'
                                                      ? {
                                                          [K in P['key']]?:
                                                            | Extract<
                                                                [] | readonly [] | undefined,
                                                                T[K]
                                                              >
                                                            | undefined;
                                                        }
                                                      : P['test'] extends 'positive'
                                                        ? {
                                                            [K in P['key']]?:
                                                              | PositiveNumberMatch<T[K], false>
                                                              | undefined;
                                                          }
                                                        : P['test'] extends 'bytesPositive'
                                                          ? {
                                                              [K in P['key']]?:
                                                                | BytesPositiveMatch<T[K], false>
                                                                | undefined;
                                                            }
                                                          : P['test'] extends 'nonblank'
                                                            ? {
                                                                [K in P['key']]?:
                                                                  | NonblankMatch<T[K], false>
                                                                  | undefined;
                                                              }
                                                            : Inactive<T, P['key']>
  : unknown;
type Every<T, P extends readonly Predicate[]> = P extends readonly [
  infer H extends Predicate,
  ...infer R extends readonly Predicate[],
]
  ? Satisfy<T, H> & Every<T, R>
  : unknown;
type None<T, P extends readonly Predicate[]> = P extends readonly [
  infer H extends Predicate,
  ...infer R extends readonly Predicate[],
]
  ? Reject<T, H> & None<T, R>
  : unknown;
type NotEvery<T, P extends readonly Predicate[]> = P extends readonly [
  infer H extends Predicate,
  ...infer R extends readonly Predicate[],
]
  ? Reject<T, H> | NotEvery<T, R>
  : never;
type Exclusive<T, K extends keyof T> = {
  [P in K]: Pick<T, P> & Inactive<T, Exclude<K, P>>;
}[K];
// Select a group that may be active; all other groups must be inactive.
// A group's predicates are alternatives, so its members may coexist.
type ExclusiveGroups<
  T,
  G extends readonly (readonly Predicate[])[],
  Before = unknown,
> = G extends readonly [
  infer H extends readonly Predicate[],
  ...infer Rest extends readonly (readonly Predicate[])[],
]
  ? (Before & NoGroups<T, Rest>) | ExclusiveGroups<T, Rest, Before & None<T, H>>
  : never;
type NoGroups<T, G extends readonly (readonly Predicate[])[]> = G extends readonly [
  infer H extends readonly Predicate[],
  ...infer Rest extends readonly (readonly Predicate[])[],
]
  ? None<T, H> & NoGroups<T, Rest>
  : unknown;
type Tuple<E, N extends number, A extends readonly E[] = readonly []> = number extends N
  ? readonly E[]
  : A['length'] extends N
    ? A
    : Tuple<E, N, readonly [...A, E]>;
type UpTo<E, N extends number, A extends readonly E[] = readonly []> = number extends N
  ? readonly E[]
  : A['length'] extends N
    ? A
    : A | UpTo<E, N, readonly [...A, E]>;
type BoundedArray<V, R extends { min: number; max?: number }> = V extends readonly (infer E)[]
  ? readonly [...Tuple<E, R['min']>, ...E[]] &
      (R extends { max: infer M extends number } ? UpTo<E, M> : readonly E[])
  : V; // Scalar operand representations are checked at runtime.
type Arity<T, R extends { key: string; min: number; max?: number }> = R['key'] extends keyof T
  ? R['min'] extends 0
    ? { [K in R['key']]?: BoundedArray<Exclude<T[K], undefined>, R> | undefined }
    : { [K in R['key']]-?: BoundedArray<Exclude<T[K], undefined>, R> }
  : never;
type Unless<T, W> = W extends Predicate
  ? Reject<T, W>
  : W extends readonly Predicate[]
    ? NotEvery<T, W>
    : never;
type Apply<T, R extends Constraint> = R extends { guard: infer G extends readonly Predicate[] }
  ? NotEvery<T, G> | ApplyBody<T, R>
  : ApplyBody<T, R>;
type SkipRemotes<V extends string> = V extends `remotes/${infer R}` ? R : V;
type SkipRefs<V extends string> = V extends `refs/${infer R}` ? SkipRemotes<R> : SkipRemotes<V>;
type TrackStartPointCheck<V extends string> = string extends V
  ? true
  : SkipRefs<V> extends `${infer _Remote}/${infer Branch}`
    ? Branch extends ''
      ? false
      : BranchNameLiteral<Branch>
    : false;
/**
 * --track without -c/-C/--orphan needs a start point with a nonempty valid branch name after its
 * first '/'.
 */
export type TrackStartPointLiteral<V> = [V] extends [string]
  ? false extends (V extends string ? TrackStartPointCheck<V> : false)
    ? false
    : true
  : false;
/** Mirrors revParseRangeWord: try_difference takes any word with "..", except "..". */
type RevParseRange<W extends string> = W extends '..'
  ? false
  : W extends `${string}..${string}`
    ? true
    : false;
type RevParseSpace = ' ' | '\t' | '\n' | '\v' | '\f' | '\r';
type RevParseDigit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
/** Digits with at least one nonzero digit, nine at most (so the value is a positive int). */
type RevParseShortDigits<
  S extends string,
  Count extends readonly unknown[] = readonly [],
  Nonzero extends boolean = false,
> = S extends ''
  ? Nonzero
  : Count['length'] extends 9
    ? 'unknown'
    : S extends `${infer D}${infer R}`
      ? D extends RevParseDigit
        ? RevParseShortDigits<R, readonly [...Count, D], D extends '0' ? Nonzero : true>
        : false
      : false;
/** Whether a "^-" suffix is a strtoul number whose int value is positive: a "-" sign or ten or
 * more digits (which wrap) are left to runtime. */
type RevParseStrtoul<S extends string> = S extends `${RevParseSpace}${infer R}`
  ? RevParseStrtoul<R>
  : S extends `-${infer R}`
    ? RevParseShortDigits<R> extends false
      ? false
      : 'unknown'
    : S extends `+${infer R}`
      ? RevParseShortDigits<R>
      : RevParseShortDigits<S>;
/** Mirrors revParseParentMark (the first "^!", else "^@", else "^-" decides). */
type RevParseParentMark<W extends string> = W extends `${string}^!${infer R}`
  ? R extends ''
    ? '!'
    : never
  : W extends `${string}^@${infer R}`
    ? R extends ''
      ? '@'
      : never
    : W extends `${string}^-${infer R}`
      ? R extends ''
        ? '-'
        : RevParseStrtoul<R> extends infer T
          ? T extends true
            ? '-'
            : T extends 'unknown'
              ? '?'
              : never
          : never
      : never;
type RevParseShorthand<W extends string> =
  RevParseRange<W> extends true ? true : [RevParseParentMark<W>] extends [never] ? false : true;
/** A rev-parse word whose only shorthand is a final "^@", which keeps the default for a root
 * commit. */
type RevParseParentsOnly<W extends string> =
  RevParseRange<W> extends true ? false : '@' extends RevParseParentMark<W> ? true : false;
/** A shorthand-looking rev-parse word that may still resolve as one object. */
type RevParseWhole<W extends string> = W extends
  | `${string}:${string}`
  | `${string}{${string}`
  | `^${string}`
  ? true
  : false;
type RevParseVerifyMode = 'one' | 'default' | 'at-most-one';
/** Mirrors validRevParseVerifyWords. A template or broad string word is recorded and the known
 * words are still checked: they are refused only when they fail whatever that word is (a lone
 * "^" or a second plain word); the rest is left to runtime. A union of literals is checked per
 * member. */
type RevParseVerifyWords<
  V,
  Mode extends RevParseVerifyMode,
  Plain extends readonly unknown[] = readonly [],
  Range extends boolean = false,
  Whole extends boolean = false,
  Unknown extends boolean = false,
> = V extends readonly [infer H, ...infer R]
  ? H extends string
    ? IsUnknownScalar<H> extends true
      ? RevParseVerifyWords<R, Mode, Plain, Range, Whole, true>
      : '?' extends RevParseParentMark<H>
        ? RevParseVerifyWords<R, Mode, Plain, Range, Whole, true>
        : H extends '^'
          ? false
          : RevParseShorthand<H> extends true
            ? RevParseWhole<H> extends true
              ? RevParseVerifyWords<R, Mode, Plain, Range, true, Unknown>
              : RevParseParentsOnly<H> extends true
                ? RevParseVerifyWords<R, Mode, Plain, Range, Whole, Unknown>
                : RevParseVerifyWords<R, Mode, Plain, true, Whole, Unknown>
            : Plain['length'] extends 1
              ? false
              : RevParseVerifyWords<R, Mode, readonly [...Plain, H], Range, Whole, Unknown>
    : true
  : V extends readonly []
    ? Unknown extends true
      ? true
      : Plain['length'] extends 1
        ? true
        : Mode extends 'at-most-one'
          ? true
          : Mode extends 'default'
            ? Range extends true
              ? Whole
              : true
            : Whole
    : true;
/** config-values.ts INT64: builtin/config.c normalize_value reads --type=int as a signed 64-bit integer. */
type ConfigInt64 = { kind: 'integer'; signed: true; bits: 64 };
type ScalarValue<V, P, Negative extends boolean = false> = V extends undefined
  ? V
  : P extends 'rev-parse-verify-one' | 'rev-parse-verify-default' | 'rev-parse-verify-at-most-one'
    ? RevParseVerifyWords<
        V,
        P extends 'rev-parse-verify-one'
          ? 'one'
          : P extends 'rev-parse-verify-default'
            ? 'default'
            : 'at-most-one'
      > extends true
      ? V
      : never
    : P extends 'blame-line-range'
      ? BlameLineRangeLiteral<V> extends true
        ? V
        : never
      : P extends 'log-line-range'
        ? LogLineRangeLiteral<V> extends true
          ? V
          : never
        : P extends
              | 'revision-base'
              | 'revision-base-separated'
              | 'revision-exclude-parent'
              | 'revision-exclude-parent-separated'
          ? RevisionWordLiteral<V, P> extends true
            ? V
            : never
          : P extends 'revision-default'
            ? RevisionDefaultLiteral<V> extends true
              ? V
              : never
            : P extends 'track-start-point'
              ? TrackStartPointLiteral<V> extends true
                ? V
                : never
              : P extends GitBooleanCallback
                ? GitBooleanCallbackLiteral<V, P> extends true
                  ? V
                  : never
                : P extends GitNumericParser
                  ? GitNumericLiteral<V, P> extends true
                    ? V
                    : never
                  : P extends 'depth-initial'
                    ? DepthInitialLiteral<V> extends true
                      ? V
                      : never
                    : P extends 'branch-name'
                      ? BranchNameLiteral<V> extends true
                        ? V
                        : never
                      : P extends 'worktree-default-branch'
                        ? WorktreeDefaultBranchLiteral<V> extends true
                          ? V
                          : never
                        : P extends 'tag-name'
                          ? TagNameLiteral<V> extends true
                            ? V
                            : never
                          : P extends 'tag-refname'
                            ? TagRefnameLiteral<V> extends true
                              ? V
                              : never
                            : P extends 'bisect-term'
                              ? BisectTermLiteral<V> extends true
                                ? V
                                : never
                              : P extends 'gc-prune' | 'expiry-date'
                                ? (V extends string ? ExpiryDateLiteral<V> : true) extends true
                                  ? V
                                  : never
                                : P extends 'archive-output-format'
                                  ? ArchiveOutputLiteral<V> extends true
                                    ? V
                                    : never
                                  : P extends 'sparse-cone-directory'
                                    ? SparseConeDirectoryLiteral<V> extends true
                                      ? V
                                      : never
                                    : P extends 'notes-ref'
                                      ? NotesRefLiteral<V> extends true
                                        ? V
                                        : never
                                      : P extends 'reflog-selector'
                                        ? ReflogSelectorLiteral<V> extends true
                                          ? V
                                          : never
                                        : P extends 'reflog-write-operands'
                                          ? ReflogWriteOperandsLiteral<V> extends true
                                            ? V
                                            : never
                                          : P extends 'initial-branch'
                                            ? InitialBranchLiteral<V> extends true
                                              ? V
                                              : never
                                            : P extends 'submodule-add-repository'
                                              ? V extends string
                                                ? // string and templates with holes (pattern keys) are checked at runtime.
                                                  {} extends Record<V, 1>
                                                  ? V
                                                  : V extends
                                                        | `./${string}`
                                                        | `../${string}`
                                                        | `.\\${string}`
                                                        | `..\\${string}`
                                                        | `/${string}`
                                                        | `\\${string}`
                                                        | `${string}:${string}`
                                                    ? V
                                                    : never
                                                : V
                                              : P extends 'upstream-name'
                                                ? UpstreamNameLiteral<V> extends true
                                                  ? V
                                                  : never
                                                : P extends 'forked-pattern'
                                                  ? ForkedPatternLiteral<V> extends true
                                                    ? V
                                                    : never
                                                  : P extends 'refname-onelevel'
                                                    ? RefnameOnelevelLiteral<V> extends true
                                                      ? V
                                                      : never
                                                    : P extends 'refs-prefix'
                                                      ? IsUnknownScalar<V> extends true
                                                        ? V
                                                        : V extends `refs/${string}`
                                                          ? V
                                                          : never
                                                      : P extends 'ident-line'
                                                        ? IdentLineLiteral<V> extends true
                                                          ? V
                                                          : never
                                                        : P extends 'commit-author'
                                                          ? CommitAuthorLiteral<V> extends true
                                                            ? V
                                                            : never
                                                          : P extends 'commit-date'
                                                            ? CommitDateLiteral<V> extends true
                                                              ? V
                                                              : never
                                                            : P extends 'ref-sort-key'
                                                              ? RefSortKeyLiteral<V> extends true
                                                                ? V
                                                                : never
                                                              : P extends 'ref-format'
                                                                ? RefFormatLiteral<V> extends true
                                                                  ? V
                                                                  : never
                                                                : P extends 'config-key'
                                                                  ? ConfigKeyLiteral<V> extends true
                                                                    ? V
                                                                    : never
                                                                  : P extends 'config-section-name'
                                                                    ? ConfigSectionNameLiteral<V> extends true
                                                                      ? V
                                                                      : never
                                                                    : P extends 'config-value-color'
                                                                      ? GitColorLiteral<V> extends true
                                                                        ? V
                                                                        : never
                                                                      : P extends 'config-url'
                                                                        ? ConfigUrlLiteral<V> extends true
                                                                          ? V
                                                                          : never
                                                                        : P extends 'config-comment'
                                                                          ? V extends `${string}\n${string}`
                                                                            ? never
                                                                            : V
                                                                          : P extends 'config-value-bool'
                                                                            ? GitBooleanLiteral<V> extends true
                                                                              ? V
                                                                              : never
                                                                            : P extends 'config-value-int'
                                                                              ? GitIntegerLiteral<
                                                                                  V,
                                                                                  ConfigInt64
                                                                                > extends true
                                                                                ? V
                                                                                : never
                                                                              : P extends
                                                                                    | 'object-filter'
                                                                                    | 'object-filter-auto'
                                                                                ? V extends undefined
                                                                                  ? V
                                                                                  : V extends string
                                                                                    ? ObjectFilterLiteral<
                                                                                        V,
                                                                                        P extends 'object-filter-auto'
                                                                                          ? true
                                                                                          : false,
                                                                                        Negative
                                                                                      > extends true
                                                                                      ? V
                                                                                      : never
                                                                                    : never
                                                                                : P extends StringCallbackParser
                                                                                  ? StringCallbackLiteral<
                                                                                      V,
                                                                                      P
                                                                                    > extends true
                                                                                    ? V
                                                                                    : never
                                                                                  : P extends PushRefspecParser
                                                                                    ? PushRefspecLiteral<
                                                                                        V,
                                                                                        P
                                                                                      > extends true
                                                                                      ? V
                                                                                      : never
                                                                                    : P extends ConfigParameterParser
                                                                                      ? ConfigParameterLiteral<
                                                                                          V,
                                                                                          P
                                                                                        > extends true
                                                                                        ? V
                                                                                        : never
                                                                                      : V;
type ScalarList<V, P, Single extends boolean = false> = V extends undefined
  ? V
  : V extends readonly unknown[]
    ? { [I in keyof V]: ScalarValue<Exclude<V[I], undefined>, P> }
    : Single extends true
      ? V extends string
        ? ScalarValue<V, P>
        : never
      : never;
type ApplyBody<T, R extends Constraint> = R extends {
  kind: 'eachScalar';
  key: infer K extends keyof T;
  parser: infer P;
}
  ? { [F in K]?: ScalarList<T[F], P, R extends { single: true } ? true : false> | undefined }
  : R extends {
        kind: 'scalar';
        key: infer K extends keyof T;
        parser: infer P;
      }
    ? {
        [F in K]?:
          | ScalarValue<T[F], P, R extends { negativeMagnitudes: true } ? true : false>
          | undefined;
      }
    : R extends {
          kind: 'range';
          key: infer K extends keyof T;
          min: infer M extends number;
        }
      ?
          | {
              [P in K]?:
                | (R extends { max: infer U extends number }
                    ? NumberAtMost<NumberAtLeast<T[P], M>, U>
                    : NumberAtLeast<T[P], M>)
                | undefined;
            }
          | (R extends { when: infer W } ? Unless<T, W> : never)
      : R extends { kind: 'integer'; key: infer K extends keyof T; min: infer M extends number }
        ? {
            [P in K]?:
              | SafeIntegerAtLeast<T[P], M, R extends { allowBoolean: true } ? true : false>
              | undefined;
          }
        : R extends {
              kind: 'arity';
              key: string;
              min: number;
              max?: number;
            }
          ? Arity<T, R> | (R extends { when: infer W } ? Unless<T, W> : never)
          : R extends {
                kind: 'required';
                required: infer P extends readonly Predicate[];
              }
            ? Every<T, P>
            : R extends {
                  kind: 'exclusiveGroups';
                  groups: infer G extends readonly (readonly Predicate[])[];
                }
              ? G extends readonly []
                ? unknown
                : ExclusiveGroups<T, G>
              : R extends {
                    kind: 'exclusive';
                    keys: infer K extends readonly string[];
                  }
                ? Exclusive<T, Extract<K[number], keyof T>>
                : R extends {
                      kind: 'requiresAny';
                      when: infer P extends Predicate;
                      choices: infer Q extends readonly Predicate[];
                    }
                  ?
                      | Reject<T, P>
                      | (Q[number] extends infer C extends Predicate
                          ? C extends unknown
                            ? Satisfy<T, C>
                            : never
                          : never)
                  : R extends {
                        kind: 'requires';
                        when: infer P extends Predicate;
                        required: infer Q extends readonly Predicate[];
                      }
                    ? Reject<T, P> | Every<T, Q>
                    : R extends {
                          kind: 'conflicts';
                          when: infer P extends Predicate;
                          others: infer Q extends readonly Predicate[];
                        }
                      ? Reject<T, P> | None<T, Q>
                      : R extends { kind: 'forbid'; when: infer P extends readonly Predicate[] }
                        ? NotEvery<T, P>
                        : R extends {
                              kind: 'elements';
                              key: infer K extends keyof T;
                              allowed: infer V extends readonly unknown[];
                              maxOutside: infer N extends number;
                            }
                          ? MaxOutside<
                              T,
                              K,
                              R extends { withKey: infer W }
                                ? W extends keyof T
                                  ? [T[W]]
                                  : [never]
                                : [],
                              V[number],
                              N
                            >
                          : R extends {
                                kind: 'elements';
                                key: infer K extends keyof T;
                                allowed: infer V extends readonly unknown[];
                              }
                            ? {
                                [P in K]?:
                                  | AllowedElements<Exclude<T[P], undefined>, V[number]>
                                  | undefined;
                              }
                            : R extends { kind: 'unsupported'; removed: true }
                              ? // Keys removed from the option type stay out of it (still refused at run time).
                                unknown
                              : R extends {
                                    kind: 'unsupported';
                                    keys: infer K extends readonly string[];
                                  }
                                ? { [P in K[number]]?: undefined }
                                : R extends {
                                      kind: 'value';
                                      key: infer K extends keyof T;
                                      allowed: infer V extends readonly unknown[];
                                    }
                                  ? { [P in K]?: Extract<V[number], T[P]> | undefined }
                                  : unknown; // Unmodeled scalar languages remain runtime checks.

type Rules<T, R extends readonly Constraint[]> = R extends readonly [
  infer H extends Constraint,
  ...infer Rest extends readonly Constraint[],
]
  ? (CombinedRule<H> extends true ? unknown : Apply<T, H>) & Rules<T, Rest>
  : unknown;
// Unguarded forbid rules, and unguarded exclusive rules with a fixed list of keys, are expanded
// together (CombinedForbids, CombinedExclusive) rather than one by one. The combined exclusive
// expansion walks the keys one by one, so a rule whose keys are an open list (readonly
// ('a' | 'b')[], or a tuple with a rest element) is expanded on its own, with every key it names.
type CombinedRule<H> = H extends { kind: 'forbid'; guard?: undefined }
  ? true
  : H extends { kind: 'exclusive'; guard?: undefined; keys: infer K extends readonly string[] }
    ? number extends K['length']
      ? false
      : true
    : false;
// The rules without exclusive rules whose keys are an open list.
type FixedExclusiveRules<
  R extends readonly Constraint[],
  Acc extends readonly Constraint[] = [],
> = number extends R['length']
  ? R
  : R extends readonly [infer H extends Constraint, ...infer Rest extends readonly Constraint[]]
    ? FixedExclusiveRules<
        Rest,
        H extends { kind: 'exclusive'; keys: infer K extends readonly string[] }
          ? number extends K['length']
            ? Acc
            : [...Acc, H]
          : [...Acc, H]
      >
    : Acc;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type UnguardedForbids<R extends readonly Constraint[]> = R extends readonly [
  infer H,
  ...infer Rest extends readonly Constraint[],
]
  ? H extends { kind: 'forbid'; guard?: undefined; when: infer P extends readonly Predicate[] }
    ? [P, ...UnguardedForbids<Rest>]
    : UnguardedForbids<Rest>
  : [];
type LastPredicates<
  F extends readonly (readonly Predicate[])[],
  Prefix extends readonly Predicate[],
> = F extends readonly [
  infer H extends readonly Predicate[],
  ...infer Rest extends readonly (readonly Predicate[])[],
]
  ? H extends readonly [...infer I, infer L extends Predicate]
    ? Same<I, Prefix> extends true
      ? [L, ...LastPredicates<Rest, Prefix>]
      : LastPredicates<Rest, Prefix>
    : LastPredicates<Rest, Prefix>
  : [];
type SeenPrefix<Seen extends readonly unknown[], Prefix> = Seen extends readonly [
  infer H,
  ...infer Rest,
]
  ? Same<H, Prefix> extends true
    ? true
    : SeenPrefix<Rest, Prefix>
  : false;
// Forbid rules that share every predicate but the last are combined: not all of A, B and X1, and
// not all of A, B and X2, is the same as not A, or not B, or neither X1 nor X2. Intersecting the
// rules one by one would multiply their alternatives instead.
type CombinedForbids<
  T,
  F extends readonly (readonly Predicate[])[],
  All extends readonly (readonly Predicate[])[] = F,
  Seen extends readonly unknown[] = [],
> = F extends readonly [
  infer H extends readonly Predicate[],
  ...infer Rest extends readonly (readonly Predicate[])[],
]
  ? H extends readonly [...infer I extends readonly Predicate[], Predicate]
    ? SeenPrefix<Seen, I> extends true
      ? CombinedForbids<T, Rest, All, Seen>
      : (NotEvery<T, I> | None<T, LastPredicates<All, I>>) &
          CombinedForbids<T, Rest, All, [...Seen, I]>
    : never // A forbid with no predicates, or with an open list of them, always applied.
  : unknown;
// Each element of a rule tuple is one rule; a union of rules in one element is not supported here.
// Unguarded exclusive rules are combined into one union over the largest sets of keys that may be
// active together. Intersecting each rule's union separately would multiply the members (several
// thousand for push) before TypeScript could discard the redundant ones.
// Every key once, in rule order; accumulated so that long rule lists stay within the depth limit.
// Only keys the option type declares take part: the rule-by-rule form never constrained the
// others, and an undeclared key must not join otherwise independent rules into one group.
type ExclusiveKeys<
  T,
  R extends readonly Constraint[],
  Acc extends readonly string[] = [],
> = R extends readonly [infer H, ...infer Rest extends readonly Constraint[]]
  ? H extends { kind: 'exclusive'; guard?: undefined; keys: infer K extends readonly string[] }
    ? IsUnion<Extract<K[number], keyof T>> extends true
      ? ExclusiveKeys<T, Rest, AddKeys<Acc, K, Extract<keyof T, string>>>
      : ExclusiveKeys<T, Rest, Acc> // One declared key constrains nothing.
    : ExclusiveKeys<T, Rest, Acc>
  : Acc;
type AddKeys<
  Acc extends readonly string[],
  K extends readonly string[],
  Declared extends string,
> = K extends readonly [infer H extends string, ...infer Rest extends readonly string[]]
  ? AddKeys<
      [H] extends [Acc[number]] ? Acc : [H] extends [Declared] ? [...Acc, H] : Acc,
      Rest,
      Declared
    >
  : Acc;
type ConflictPairs<T, R extends readonly Constraint[]> = R[number] extends infer H
  ? H extends { kind: 'exclusive'; guard?: undefined; keys: infer K extends readonly string[] }
    ? PairsOf<Extract<K[number], keyof T>>
    : never
  : never;
type PairsOf<K extends string, All extends string = K> = K extends unknown
  ? `${K}\n${Exclude<All, K>}`
  : never;
type CanJoin<H extends string, S extends string, Bad extends string> = [
  Extract<`${H}\n${S}`, Bad>,
] extends [never]
  ? true
  : false;
// Each set is wrapped in a tuple so that the sets stay apart in the union.
type ActiveSets<
  Keys extends readonly string[],
  Bad extends string,
  All extends string,
  S extends string = never,
> = Keys extends readonly [infer H extends string, ...infer Rest extends readonly string[]]
  ? [H] extends [S]
    ? ActiveSets<Rest, Bad, All, S>
    : CanJoin<H, S, Bad> extends true
      ? // Leaving H out can only end in a maximal set when H conflicts with a key that is
        // already in the set or still undecided; otherwise H must be added. Without this cut,
        // k independent exclusive pairs would explore 3^k leaves for their 2^k sets.
        CanJoin<H, S | Rest[number], Bad> extends true
        ? ActiveSets<Rest, Bad, All, S | H>
        : ActiveSets<Rest, Bad, All, S | H> | ActiveSets<Rest, Bad, All, S>
      : ActiveSets<Rest, Bad, All, S>
  : Maximal<S, Bad, All> extends true
    ? [S]
    : never;
type Maximal<S extends string, Bad extends string, All extends string> = true extends (
  Exclude<All, S> extends infer H extends string
    ? H extends unknown
      ? CanJoin<H, S, Bad>
      : never
    : never
)
  ? false
  : true;
// Keys of exclusive rules that share no key with each other never interact, so each group of
// connected rules is expanded on its own and the groups are intersected, as single rules were.
type ExclusiveComponents<
  T,
  R extends readonly Constraint[],
  Groups extends readonly string[] = [],
> = R extends readonly [infer H, ...infer Rest extends readonly Constraint[]]
  ? H extends { kind: 'exclusive'; guard?: undefined; keys: infer K extends readonly string[] }
    ? IsUnion<Extract<K[number], keyof T>> extends true
      ? ExclusiveComponents<T, Rest, JoinGroup<Groups, Extract<K[number], keyof T>>>
      : // A rule with one declared key constrains nothing, and one with none is left to
        // UnsatisfiableRule. Leaving them out also keeps such keys from being walked first.
        ExclusiveComponents<T, Rest, Groups>
    : ExclusiveComponents<T, Rest, Groups>
  : Groups;
type JoinGroup<
  Groups extends readonly string[],
  K extends string,
  Kept extends readonly string[] = [],
> = Groups extends readonly [infer G extends string, ...infer Rest extends readonly string[]]
  ? [Extract<G, K>] extends [never]
    ? JoinGroup<Rest, K, [...Kept, G]>
    : JoinGroup<Rest, K | G, Kept>
  : [...Kept, K];
type KeysIn<
  Keys extends readonly string[],
  G extends string,
  Acc extends readonly string[] = [],
> = Keys extends readonly [infer H extends string, ...infer Rest extends readonly string[]]
  ? KeysIn<Rest, G, [H] extends [G] ? [...Acc, H] : Acc>
  : Acc;
// When every two keys of a group conflict (one rule, or rules that pair them all), at most one key
// is active, which the per-key union of Exclusive states without walking the subsets.
// Walking the subsets of a larger group can reach the instantiation limit (some 21-key groups do,
// depending on how their rules overlap), so its rules are expanded one by one there, as before.
// The largest group in the catalogue has 6 keys.
type SmallGroup = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16;
type RulesInGroup<T, R extends readonly Constraint[], G extends string> = R extends readonly [
  infer H,
  ...infer Rest extends readonly Constraint[],
]
  ? H extends { kind: 'exclusive'; guard?: undefined; keys: infer K extends readonly string[] }
    ? [Extract<K[number], G>] extends [never]
      ? RulesInGroup<T, Rest, G>
      : Exclusive<T, Extract<K[number], keyof T>> & RulesInGroup<T, Rest, G>
    : RulesInGroup<T, Rest, G>
  : unknown;
type GroupExclusive<
  T,
  R extends readonly Constraint[],
  Keys extends readonly string[],
  Bad extends string,
> = [PairsOf<Keys[number]>] extends [Bad]
  ? Exclusive<T, Extract<Keys[number], keyof T>>
  : Keys['length'] extends SmallGroup
    ? GroupSets<T, Keys, Bad>
    : RulesInGroup<T, R, Keys[number]>;
type GroupSets<T, Keys extends readonly string[], Bad extends string> = ActiveSets<
  Keys,
  Bad,
  Keys[number]
> extends infer Set
  ? Set extends [infer S extends string]
    ? Pick<T, Extract<S, keyof T>> & Inactive<T, Extract<Exclude<Keys[number], S>, keyof T>>
    : never
  : never;
// An exclusive rule none of whose keys the type declares made the whole option type never when
// each rule was expanded on its own. The combined expansion keeps that result.
type UnsatisfiableRule<T, R extends readonly Constraint[]> = number extends R['length']
  ? false
  : true extends (
        R[number] extends infer H
          ? H extends {
              kind: 'exclusive';
              guard?: undefined;
              keys: infer K extends readonly string[];
            }
            ? [Extract<K[number], keyof T>] extends [never]
              ? true
              : false
            : false
          : false
      )
    ? true
    : false;
type GroupsExclusive<
  T,
  R extends readonly Constraint[],
  Groups extends readonly string[],
  Keys extends readonly string[],
  Bad extends string,
> = Groups extends readonly [infer G extends string, ...infer Rest extends readonly string[]]
  ? GroupExclusive<T, R, KeysIn<Keys, G>, Bad> & GroupsExclusive<T, R, Rest, Keys, Bad>
  : unknown;
type CombinedExclusive<T, R extends readonly Constraint[]> = GroupsExclusive<
  T,
  R,
  ExclusiveComponents<T, R>,
  ExclusiveKeys<T, R>,
  ConflictPairs<T, R>
>;
export type Constrained<T, R extends readonly Constraint[]> = ConstrainedBy<T, ExpandedRules<R>>;
type ConstrainedBy<T, R extends readonly Constraint[]> = T &
  (UnsatisfiableRule<T, FixedExclusiveRules<R>> extends true ? never : unknown) &
  CombinedExclusive<T, FixedExclusiveRules<R>> &
  CombinedForbids<T, UnguardedForbids<R>> &
  Rules<T, R>;
// Rules that the option type writes out itself (typedByOptionType) are left out of the expansion.
type ExpandedRules<
  R extends readonly Constraint[],
  Acc extends readonly Constraint[] = [],
> = number extends R['length']
  ? R
  : R extends readonly [infer H extends Constraint, ...infer Rest extends readonly Constraint[]]
    ? ExpandedRules<Rest, H extends { typedByOptionType: true } ? Acc : [...Acc, H]>
    : Acc;

/**
 * The requirement of one rule, without intersecting the entire input state again. Every optional
 * key of a requirement also accepts `undefined`, as it does without `exactOptionalPropertyTypes`:
 * an option that was not given is `undefined` in the state (`Empty`), and `{ key?: never }` would
 * otherwise refuse it under that setting. Each optional key says so where it is written
 * (`?: X | undefined`), so the requirement is not walked again for every call;
 * `src/constraints/exact-optional.test.ts` checks every rule kind and predicate under the setting.
 */
export type ConstraintRequirement<T, R extends Constraint> = Apply<T, R>;
