import type { NormalizablePathLiteral } from '../constraints/apply-directory-types.js';
import type { ArchiveVirtualFileLiteral } from '../constraints/archive-types.js';
import type { AsciiLower, AsciiUpper } from '../constraints/ascii-types.js';
import type { ExpiryDateLiteral } from '../constraints/commit-ident-types.js';
import type { CompoundDecimalParser } from '../constraints/compound-decimal.js';
import type { CompoundDecimalLiteral } from '../constraints/compound-decimal-types.js';
import type { FastImportUnsignedParser } from '../constraints/fast-import-unsigned.js';
import type { FastImportUnsignedLiteral } from '../constraints/fast-import-unsigned-types.js';
import type { GitBooleanCallback, GitBooleanSource } from '../constraints/git-boolean.js';
import type {
  GitBooleanCallbackLiteral,
  GitBooleanCallbackValue,
} from '../constraints/git-boolean-types.js';
import type {
  GitDecimalCallback,
  GitDecimalCallbacks,
  GitDecimalParser,
  LegacyGitDecimal,
} from '../constraints/git-decimal.js';
import type { GitIntegerParser } from '../constraints/git-integer.js';
import type {
  GitNumericLiteral,
  GitNumericParser,
  GitNumericValue,
} from '../constraints/git-numeric-types.js';
import type { GitTimestampParser } from '../constraints/git-timestamp.js';
import type { MainlineLiteral, MainlineValue } from '../constraints/mainline-types.js';
import type { Constraint, Evidence, Predicate } from '../constraints/model.js';
import type { NumberLiteralOrder, SafeIntegerAtLeast } from '../constraints/number-types.js';
import type { ObjectFilterLiteral } from '../constraints/object-filter-types.js';
import type { StringCallbackParser } from '../constraints/string-callback.js';
import type {
  StringCallbackLiteral,
  StringCallbackValue,
} from '../constraints/string-callback-types.js';
import type {
  Constrained,
  ConstraintRequirement,
  RevisionListStatus,
} from '../constraints/types.js';
import type { GitContext } from '../core/context.js';
import type { Repo } from '../core/repo.js';
import type { GitOutputMode, RawExecOpts, RawResult } from '../core/types.js';
import type { ArgumentsHaveLiteralNul } from './argument-string-types.js';
import type { DashOperandRefused } from './dash-operand-types.js';
import type { COMMAND_SPECS } from './generated.js';
import type { GrepArgumentsRefused, GrepMarkerSeparatorRefused } from './grep-pattern-types.js';
import type { CheckedGuiArguments, CommandGrammarContext } from './gui-syntax.js';
import type { InitialParserInputs } from './initial-parser-inputs.js';
import type { InitialParserPass } from './initial-parser-pass-types.js';
import type { PartitionRemaining, RevisionParserPass } from './revision-parser-pass-types.js';
import type { GLOBAL_HELP_DISPATCH_OPTIONS, OptionSpec } from './spec.js';
import type { SvnSelect, SvnTokens, SvnWords } from './svn-dispatch-types.js';

export type GitCommandName = keyof typeof COMMAND_SPECS;
type Spec<C extends GitCommandName> = (typeof COMMAND_SPECS)[C];
type Options<C extends GitCommandName> = Spec<C>['options'];
export type DocumentationCommand = {
  [C in GitCommandName]: Spec<C> extends { argv: readonly [string] }
    ? Spec<C> extends { executable: unknown }
      ? never
      : C
    : never;
}[GitCommandName];
type DocumentationOptions = Omit<Options<'help'>, keyof typeof GLOBAL_HELP_DISPATCH_OPTIONS> &
  typeof GLOBAL_HELP_DISPATCH_OPTIONS;
type DocumentationFlag = keyof DocumentationOptions;
/** Documentation argv has its own option shapes, independent of the original command. */
type DocumentationArgument =
  | {
      [K in DocumentationFlag]: DocumentationOptions[K] extends OptionSpec
        ? Token<K, DocumentationOptions[K]['value'], Value<DocumentationOptions[K], false>>
        : never;
    }[DocumentationFlag]
  | { readonly operand: string }
  | readonly ['--'];
type NumericOption<C extends GitCommandName> =
  Spec<C> extends { numericOption: infer D extends OptionSpec } ? D : never;
/** Cache primitive public values by kind, independently of callback metadata. */
type PrimitiveValue<Kind extends OptionSpec['value']> = [Kind] extends ['flag' | 'boolean']
  ? boolean
  : [Kind] extends ['integer' | 'optional-integer']
    ? number
    : string;
type Value<S extends OptionSpec, MayBeIgnored extends boolean> = S extends {
  parser: GitNumericParser | 'python-int' | 'perl-int' | 'perl-int-gnu' | FastImportUnsignedParser;
}
  ? number | string | bigint
  : MayBeIgnored extends true
    ? PrimitiveValue<S['value']>
    : S extends { allowed: infer A extends readonly unknown[] }
      ? S extends { caseInsensitive: true }
        ? string | Exclude<A[number], string>
        : A[number]
      : PrimitiveValue<S['value']>;
/**
 * Share argument tuples by their public shape rather than complete option metadata. An optional
 * value may be given as `undefined` (no value) also under `exactOptionalPropertyTypes`.
 */
type Token<K, Kind extends OptionSpec['value'], V> = [Kind] extends ['flag']
  ? readonly [flag: K]
  : [Kind] extends ['boolean' | 'optional-string' | 'optional-integer']
    ? readonly [flag: K, value?: V | undefined]
    : readonly [flag: K, value: V];
/** Tuples identify options; objects identify positional operands. Their order is preserved. */
/**
 * A parser exit can skip the checks of earlier values, so their allowed-value vocabularies are
 * widened. A command whose only exits are sole completion words (no exit flags) never skips a
 * value: the exit word is then the whole argument list.
 */
type ExitIgnoresValues<C extends GitCommandName> =
  Spec<C> extends { parserExit: infer P }
    ? P extends { flags: readonly [] }
      ? P extends { firstWordExits: unknown } | { firstPassTables: unknown }
        ? true
        : false
      : true
    : false;
type LocalCommandArgumentsByName = {
  [C in GitCommandName]:
    | {
        [K in keyof Options<C>]: Options<C>[K] extends OptionSpec
          ? Token<K, Options<C>[K]['value'], Value<Options<C>[K], ExitIgnoresValues<C>>>
          : never;
      }[keyof Options<C>]
    | { readonly operand: string }
    | (Spec<C>['separator'] extends false ? never : readonly ['--'])
    | ([NumericOption<C>] extends [never] ? never : readonly [`-${number}` | `-${bigint}`]);
};
type LocalCommandArgument<C extends GitCommandName> = LocalCommandArgumentsByName[C];
type Dispatch<C extends GitCommandName> = Spec<C> extends { dispatch: infer D } ? D : never;
type DispatchOption<C extends GitCommandName> =
  Spec<C> extends {
    dispatchOptions: readonly (infer K)[];
  }
    ? K
    : never;
type DispatchTarget<C extends GitCommandName> = Extract<
  Dispatch<C>[keyof Dispatch<C>],
  GitCommandName
>;
/** Only finite allowed-value vocabularies need widening when a native exit ignores values. */
type IgnoredAllowedArguments<C extends GitCommandName> = C extends GitCommandName
  ? ExitIgnoresValues<C> extends true
    ? never
    : {
        [K in keyof Options<C>]: Options<C>[K] extends OptionSpec & { allowed: readonly unknown[] }
          ? Token<K, Options<C>[K]['value'], Value<Options<C>[K], true>>
          : never;
      }[keyof Options<C>]
  : never;
type RawIgnoredDocumentationArgument = readonly [`-${string}`] | readonly [`-${string}`, string];
/** Earlier frontend argument vocabularies remain available independently of dispatch eligibility. */
type LegacyDocumentationCommand =
  | 'shell'
  | 'filter-branch'
  | 'merge-recursive'
  | 'merge-recursive-ours'
  | 'merge-recursive-theirs'
  | 'merge-subtree';
type LegacyDocumentationArgument<C extends GitCommandName> = C extends LegacyDocumentationCommand
  ? readonly [keyof typeof GLOBAL_HELP_DISPATCH_OPTIONS]
  : never;
export type GitCommandArgument<C extends GitCommandName> =
  | LocalCommandArgument<C>
  | LocalCommandArgument<DispatchTarget<C>>
  | LegacyDocumentationArgument<C>
  | LegacyDocumentationArgument<DispatchTarget<C>>;
/**
 * Options for strict `command()`: the `raw()` options, including `throwOnNonZero`, plus the
 * output mode.
 */
export type GitCommandExecOpts<Mode extends GitOutputMode = 'text'> = RawExecOpts & {
  stdout?: Mode;
};

type OptionKeys<D> = D extends { key: infer K extends string } ? K : never;
type EffectKeys<D> = D extends { effects: readonly { key: infer K extends string }[] } ? K : never;
/** Only state keys observed by constraints or conditional effects need an unset entry. */
type ReferencedStateKeys<T> = T extends readonly unknown[]
  ? ReferencedStateKeys<T[number]>
  :
      | (T extends { key: infer K extends string } ? K : never)
      | (T extends { valueKey: infer K extends string } ? K : never)
      | (T extends { keys: readonly (infer K extends string)[] } ? K : never)
      | ReferencedStateKeys<
          T[Extract<
            keyof T,
            'guard' | 'when' | 'required' | 'choices' | 'others' | 'groups' | 'all'
          >]
        >;
type OptionReadKeys<D> = D extends unknown
  ?
      | (D extends { effects: infer E } ? ReferencedStateKeys<E> : never)
      | (D extends { checks: infer R } ? ReferencedStateKeys<R> : never)
      // An empty repeat occurrence retains undefined before the first value.
      | (D extends { skipEmpty: true } ? OptionKeys<D> : never)
  : never;
type DeclaredStateKeys<C extends GitCommandName> =
  | OptionKeys<Options<C>[keyof Options<C>]>
  | EffectKeys<Options<C>[keyof Options<C>]>
  | OptionKeys<NumericOption<C>>
  | EffectKeys<NumericOption<C>>;
/** Cache only the distributive rule-key projection; option tables keep their union semantics. */
type RuleReadKeysByName = {
  [C in GitCommandName]: ReferencedStateKeys<Spec<C>['rules']>;
};
/** Include both parser passes when deciding whether an unset or temporary key can be read. */
type ReadStateKeys<C extends GitCommandName> =
  | RuleReadKeysByName[C]
  | OptionReadKeys<
      | Options<C>[keyof Options<C>]
      | NumericOption<C>
      | RemainingOptions<C>[keyof RemainingOptions<C>]
    >;
type Empty<C extends GitCommandName> = {
  [K in
    | (DeclaredStateKeys<C> & ReadStateKeys<C>)
    | 'argumentTokens'
    | 'hasSeparator'
    | 'operand0'
    | 'operand1'
    | 'operandLast'
    | 'operandsBeforeLastOption'
    | 'inRepository']?: undefined;
} & {
  operands: readonly [];
  operandsBeforeSeparator: readonly [];
  pathsAfterSeparator: readonly [];
};
type Initial<C extends GitCommandName> =
  Spec<C> extends { initial: infer D } ? Omit<Empty<C>, keyof D> & D : Empty<C>;
/** Apply distinct parser-profile fields in one projection instead of nested omissions. */
type ProfileInitial<C extends GitCommandName, A extends readonly unknown[], P> = Omit<
  Initial<C>,
  'argumentTokens' | keyof P
> & { argumentTokens: A } & P;
/**
 * A flat mapped type rather than Omit & {...}: a chain of intersections is walked again by every
 * later conditional type. The mapping is not homomorphic, so an optional key of S becomes a
 * required key whose value may be undefined; state reads treat undefined as unset.
 */
type Put<S, K extends PropertyKey, V> = Resolved<{
  [P in keyof S | K]: P extends K ? V : P extends keyof S ? S[P] : never;
}>;
/**
 * Resolve every property of a new state at once. A state built from the previous one leaves its
 * properties unresolved, so without this a long argument list resolves a chain of one state per
 * word on its first read and exceeds the instantiation depth limit.
 */
type Resolved<S> = [S[keyof S]] extends [never] ? S : S;
/** Several Puts as one step, so a long argument list builds a shorter chain of state types. */
type PutAll<S, U> = Resolved<{
  [P in keyof S | keyof U]: P extends keyof U ? U[P] : P extends keyof S ? S[P] : never;
}>;
type OperandList<S, V> = S extends { ended: true }
  ? {
      pathsAfterSeparator: readonly [
        ...(S extends { pathsAfterSeparator: infer L extends readonly unknown[] }
          ? L
          : readonly []),
        V,
      ];
    }
  : {
      operandsBeforeSeparator: readonly [
        ...(S extends { operandsBeforeSeparator: infer L extends readonly unknown[] }
          ? L
          : readonly []),
        V,
      ];
    };
type DefaultValue<D extends OptionSpec> = D extends { clear: true }
  ? undefined
  : D extends { set: infer V }
    ? V
    : true;
type BooleanSourceOf<D> = D extends { booleanSource: infer P extends GitBooleanSource }
  ? P
  : 'modern';
type Normalize<V, D extends OptionSpec, Previous> = D extends { nativeIntegerDeferred: true }
  ? V
  : D extends {
        parser: infer P extends GitNumericParser;
      }
    ? GitNumericValue<V, P>
    : D extends { parser: infer P extends GitBooleanCallback }
      ? GitBooleanCallbackValue<V, P, Previous, BooleanSourceOf<D>>
      : D extends { parser: infer P extends StringCallbackParser }
        ? StringCallbackValue<V, P>
        : D extends { caseInsensitive: true }
          ? D extends { preserveCase: true }
            ? V extends string
              ? V extends object
                ? string
                : V
              : V
            : V extends string
              ? AsciiLower<V>
              : V
          : V;
type TokenValue<
  T extends readonly unknown[],
  D extends OptionSpec,
  Previous = undefined,
> = Normalize<
  T extends readonly [unknown, infer V]
    ? V extends undefined
      ? DefaultValue<D>
      : D extends { emptyIsUnset: true }
        ? V extends ''
          ? undefined
          : V
        : V
    : DefaultValue<D>,
  D,
  Previous
>;
type Append<S, D extends OptionSpec, V> = D extends { clear: true }
  ? readonly []
  : V extends false
    ? readonly []
    : D extends { skipEmpty: true }
      ? V extends ''
        ? D['key'] extends keyof S
          ? S[D['key']]
          : readonly []
        : Accumulate<S, D, V>
      : Accumulate<S, D, V>;
type Accumulate<S, D extends OptionSpec, V> = readonly [
  ...(D['key'] extends keyof S
    ? S[D['key']] extends readonly unknown[]
      ? S[D['key']]
      : readonly []
    : readonly []),
  V,
];
// Distinguish impossible conditions from unknown runtime values before updating parser state.
type EffectCondition<
  S,
  P extends readonly Predicate[],
  C = Constrained<
    S,
    readonly [
      {
        id: 'effect';
        kind: 'required';
        required: P;
        origin: 'git';
        source: '';
        reason: '';
      },
    ]
  >,
> = true extends WideMembership<S, P[number]>
  ? false
  : S extends C
    ? true
    : {
          [K in Extract<EffectReadKeys<P[number]>, keyof S>]: K extends keyof C
            ? [C[K]] extends [never]
              ? K
              : never
            : K;
        }[Extract<EffectReadKeys<P[number]>, keyof S>] extends never
      ? 'unknown'
      : false;
/** An includes predicate constrains its compared key, so that key decides the effect too. */
type EffectReadKeys<P> = P extends { key: infer K extends string }
  ? K | (P extends { valueKey: infer V extends string } ? V : never)
  : never;
/**
 * Membership in a list of runtime strings, or a revision check on a runtime word, stays a runtime
 * decision: the effect is not assumed.
 */
type WideMembership<S, P> = P extends { test: 'includes'; key: infer K extends keyof S }
  ? S[K] extends readonly (infer E)[]
    ? string extends E
      ? true
      : false
    : false
  : P extends {
        test: 'someFails';
        key: infer K extends keyof S;
        parser: infer Q;
      }
    ? RevisionListStatus<S[K], Q> extends 'unknown'
      ? true
      : false
    : false;
type Effect = NonNullable<OptionSpec['effects']>[number];
/**
 * Apply an option's effects as one state update: an option such as --no-patch has fifteen
 * effects, and one state per effect would let a few repeated options exceed the instantiation
 * depth limit. Each effect still reads the state as the earlier effects left it.
 */
type Effects<S, E extends NonNullable<OptionSpec['effects']>> = [S] extends [never]
  ? never
  : EffectUpdates<S, E, {}> extends infer U
    ? [keyof U] extends [never]
      ? S
      : PutAll<S, U>
    : never;
type EffectUpdates<S, E extends readonly Effect[], U> = E extends readonly [
  infer H extends Effect,
  ...infer R extends readonly Effect[],
]
  ? EffectUpdates<S, R, EffectUpdate<Omit<S, keyof U> & U, H, U>>
  : U;
type SetEffect<U, K extends PropertyKey, V> = {
  [P in keyof U | K]: P extends K ? V : P extends keyof U ? U[P] : never;
};
/** The updates U with effect H applied, reading the state V that the earlier effects left. */
type EffectUpdate<V, H extends Effect, U> = H extends {
  when: { all: infer P extends readonly Predicate[] };
}
  ? EffectCondition<V, P> extends true
    ? SetEffect<U, H['key'], H['set']>
    : EffectCondition<V, P> extends false
      ? U
      : SetEffect<U, H['key'], string | number | boolean | undefined>
  : H extends { when: { equals: infer W } }
    ? H['key'] extends keyof V
      ? V[H['key']] extends W
        ? SetEffect<U, H['key'], H['set']>
        : U
      : U
    : H extends { when: { notEquals: infer W } }
      ? H['key'] extends keyof V
        ? V[H['key']] extends W
          ? U
          : SetEffect<U, H['key'], H['set']>
        : SetEffect<U, H['key'], H['set']>
      : SetEffect<U, H['key'], H['set']>;
/** Preserve each value arm while selecting observed filename pointer semantics. */
type FilenameTokenValue<S, D extends OptionSpec, T extends readonly unknown[]> = S extends {
  filenameProfile: 'legacy';
}
  ? D extends { emptyIsUnset: true }
    ? T extends readonly [unknown, infer V]
      ? Normalize<V extends undefined ? DefaultValue<D> : V, D, undefined>
      : TokenValue<T, D>
    : TokenValue<T, D>
  : TokenValue<T, D, D['key'] extends keyof S ? S[D['key']] : undefined>;
type MissingOptionalFilenameValue<S, D extends OptionSpec, V> = V extends string
  ? V extends `:(optional)${infer Path}`
    ? Path extends ''
      ? TokenValue<readonly [unknown, V], D>
      : D['key'] extends keyof S
        ? S[D['key']]
        : undefined
    : TokenValue<readonly [unknown, V], D>
  : TokenValue<readonly [unknown, V], D>;
type UnparsedOptionState<S, D extends OptionSpec, T extends readonly unknown[]> = D extends {
  emptyIsUnset: true;
}
  ? S extends { filenameProfile: unknown }
    ? FilenameOptionState<S, D, T>
    : OrdinaryOptionState<S, D, T>
  : OrdinaryOptionState<S, D, T>;
type OrdinaryOptionState<S, D extends OptionSpec, T extends readonly unknown[]> = D extends {
  ignore: true;
}
  ? S
  : D extends { toggle: true }
    ? Put<S, D['key'], D['key'] extends keyof S ? (S[D['key']] extends true ? false : true) : true>
    : D extends { repeat: true }
      ? Put<S, D['key'], Append<S, D, TokenValue<T, D>>>
      : Put<
          S,
          D['key'],
          D extends { parser: 'mainline' }
            ? MainlineValue<TokenValue<T, D>>
            : TokenValue<T, D, D['key'] extends keyof S ? S[D['key']] : undefined>
        >;
type FilenameOptionState<S, D extends OptionSpec, T extends readonly unknown[]> = S extends {
  filenameProfile: 'optional';
  filenameIgnoredValues: infer Values;
}
  ? D extends { emptyIsUnset: true; ignore?: false }
    ? T extends readonly [unknown, infer V]
      ? Put<
          S,
          D['key'],
          V extends Values ? MissingOptionalFilenameValue<S, D, V> : FilenameTokenValue<S, D, T>
        >
      : AssignedOptionState<S, D, T>
    : AssignedOptionState<S, D, T>
  : AssignedOptionState<S, D, T>;
type AssignedOptionState<S, D extends OptionSpec, T extends readonly unknown[]> = D extends {
  ignore: true;
}
  ? D extends { emptyIsUnset: true }
    ? S extends { filenameProfile: 'legacy' | 'intermediate' }
      ? Put<S, D['key'], undefined>
      : S
    : S
  : D extends { toggle: true }
    ? Put<S, D['key'], D['key'] extends keyof S ? (S[D['key']] extends true ? false : true) : true>
    : D extends { repeat: true }
      ? Put<S, D['key'], Append<S, D, FilenameTokenValue<S, D, T>>>
      : Put<
          S,
          D['key'],
          D extends { parser: 'mainline' }
            ? MainlineValue<TokenValue<T, D>>
            : FilenameTokenValue<S, D, T>
        >;
type IntegerRangeValid<V, Min extends number, Max extends number> = V extends number
  ? [SafeIntegerAtLeast<V, Min, false>] extends [never]
    ? false
    : NumberLiteralOrder<V, Max> extends 1
      ? false
      : true
  : false;
type MissingAction = 'error' | 'allow-any' | 'print' | 'print-info' | 'allow-promisor';
type SelectedMissingActions<S, D extends OptionSpec, V> = V extends MissingAction
  ? Put<S, D['key'], V>
  : never;
// The native prescan ignores unknown actions. Preserve every possible recognized
// selection in unions/templates, alongside the prior state when an unknown value
// is possible. Opaque strings can contain any action at runtime.
type MissingOptionState<S, D extends OptionSpec, V> = V extends string
  ? V extends object
    ? S | SelectedMissingActions<S, D, MissingAction>
    :
        | (V extends MissingAction ? never : S)
        | SelectedMissingActions<S, D, Extract<MissingAction, V>>
  : S;
type OptionState<S, D extends OptionSpec, T extends readonly unknown[]> = D extends {
  parser: 'rev-list-missing';
}
  ? MissingOptionState<S, D, TokenValue<T, D>>
  : D extends { parser: { kind: 'decimal'; default: 'previous' } }
    ? T extends readonly [unknown] | readonly [unknown, undefined]
      ? S
      : UnparsedOptionState<S, D, T>
    : UnparsedOptionState<S, D, T>;
type ModeValue<D extends OptionSpec, T extends readonly unknown[]> = D extends {
  modeFromValue: true;
}
  ? TokenValue<T, D>
  : D extends { modeValue: infer M }
    ? M
    : D['key'];
// Every possible accumulated/incoming pair must select the same single mode.
type IsUnion<T, Whole = T> = T extends unknown ? ([Whole] extends [T] ? false : true) : never;
type SameMode<A, B> = [A] extends [B]
  ? [B] extends [A]
    ? [A] extends [never]
      ? false
      : string extends A
        ? false
        : number extends A
          ? false
          : IsUnion<A> extends false
            ? true
            : false
    : false
  : false;
type ModeState<S, D extends OptionSpec, T extends readonly unknown[]> = D extends {
  parser: 'revision-count';
}
  ? false extends IntegerRangeValid<TokenValue<T, D>, -2147483648, 2147483647>
    ? never
    : UncheckedModeState<S, D, T>
  : D extends { parser: 'unsigned-int' }
    ? false extends IntegerRangeValid<TokenValue<T, D>, 0, 4294967295>
      ? never
      : UncheckedModeState<S, D, T>
    : D extends { parser: 'unsigned-size' }
      ? // Literal contracts have no target ABI; represent valid LP64/LLP64 inputs.
        // Runtime parsing applies the actual size_t width on ILP32 hosts.
        false extends IntegerRangeValid<TokenValue<T, D>, 0, 9007199254740991>
        ? never
        : UncheckedModeState<S, D, T>
      : D extends { parser: 'mainline' }
        ? MainlineLiteral<TokenValue<T, D>> extends false
          ? never
          : UncheckedModeState<S, D, T>
        : UncheckedModeState<S, D, T>;
type UncheckedModeState<S, D extends OptionSpec, T extends readonly unknown[]> = D extends {
  modeGroup: infer G extends string;
}
  ? `mode:${G}` extends keyof S
    ? TokenValue<T, D> extends false | undefined
      ? never
      : SameMode<S[`mode:${G}`], ModeValue<D, T>> extends true
        ? OptionState<S, D, T>
        : never
    : TokenValue<T, D> extends false | undefined
      ? OptionState<S, D, T>
      : Put<OptionState<S, D, T>, `mode:${G}`, ModeValue<D, T>>
  : OptionState<S, D, T>;
type ParsedState<S, D extends OptionSpec, T extends readonly unknown[]> = D extends {
  parser: 'config-type';
}
  ? TokenValue<T, D> extends undefined
    ? ModeState<S, D, T>
    : D['key'] extends keyof S
      ? Exclude<S[D['key']], undefined> extends never
        ? ModeState<S, D, T>
        : Extract<TokenValue<T, D>, S[D['key']]> extends never
          ? never
          : ModeState<S, D, T>
      : ModeState<S, D, T>
  : ModeState<S, D, T>;
// Callback-only inputs avoid expanding persistent state for every argument.
type CheckedCallbackState<
  S,
  D extends OptionSpec,
  T extends readonly unknown[],
  Remaining extends readonly unknown[],
> = D extends {
  checks: infer R extends readonly Constraint[];
}
  ? CheckRules<Put<Put<S, '$value', TokenValue<T, D>>, '$remaining', Remaining>, R> extends true
    ? ParsedState<S, D, T>
    : never
  : ParsedState<S, D, T>;
type PerlDigit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
// Complement of the ASCII characters admitted by Getopt::Long PAT_INT.
type PerlIntegerForbiddenAscii =
  | AsciiUpper
  | Lowercase<AsciiUpper>
  | '\u0000'
  | '\u0001'
  | '\u0002'
  | '\u0003'
  | '\u0004'
  | '\u0005'
  | '\u0006'
  | '\u0007'
  | '\b'
  | '\t'
  | '\u000b'
  | '\f'
  | '\r'
  | '\u000e'
  | '\u000f'
  | '\u0010'
  | '\u0011'
  | '\u0012'
  | '\u0013'
  | '\u0014'
  | '\u0015'
  | '\u0016'
  | '\u0017'
  | '\u0018'
  | '\u0019'
  | '\u001a'
  | '\u001b'
  | '\u001c'
  | '\u001d'
  | '\u001e'
  | '\u001f'
  | ' '
  | '!'
  | '"'
  | '#'
  | '$'
  | '%'
  | '&'
  | "'"
  | '('
  | ')'
  | '*'
  | ','
  | '.'
  | '/'
  | ':'
  | ';'
  | '<'
  | '='
  | '>'
  | '?'
  | '@'
  | '['
  | '\\'
  | ']'
  | '^'
  | '`'
  | '{'
  | '|'
  | '}'
  | '~'
  | '\u007f';
// Long literals defer to runtime before TypeScript's instantiation limit.
type PerlIntegerDigits<
  S extends string,
  Budget extends readonly unknown[] = readonly [],
> = Budget['length'] extends 192
  ? true
  : S extends '' | '\n'
    ? true
    : S extends `${infer H}${infer R}`
      ? H extends PerlDigit | '_'
        ? PerlIntegerDigits<R, readonly [...Budget, unknown]>
        : false
      : false;
type PerlIntegerStart<
  S extends string,
  Budget extends readonly unknown[] = readonly [],
> = Budget['length'] extends 192
  ? true
  : S extends `_${infer R}`
    ? PerlIntegerStart<R, readonly [...Budget, unknown]>
    : S extends `${infer H}${infer R}`
      ? H extends PerlDigit
        ? PerlIntegerDigits<R, readonly [...Budget, unknown]>
        : false
      : false;
type PerlIntegerText<
  S extends string,
  AllowEmpty extends boolean,
> = S extends `${string}${PerlIntegerForbiddenAscii}${string}`
  ? false // A known forbidden character cannot be repaired by dynamic text elsewhere.
  : {} extends Record<S, unknown>
    ? true // Nonliteral templates and dynamic strings remain runtime inputs.
    : S extends ''
      ? AllowEmpty
      : S extends `${'+' | '-'}${infer R}`
        ? PerlIntegerStart<R>
        : PerlIntegerStart<S>;
type PerlIntegerLiteral<D extends OptionSpec, V> = V extends string
  ? V extends object
    ? true
    : PerlIntegerText<V, D extends { parser: 'perl-int-gnu' } ? true : false>
  : V extends number | bigint
    ? PerlIntegerText<`${V}`, false>
    : false;
type ScalarLiteral<D extends OptionSpec, V> = D extends { nativeIntegerDeferred: true }
  ? true
  : D extends { parser: infer P extends GitNumericParser }
    ? GitNumericLiteral<V, P>
    : D extends { parser: infer P extends GitBooleanCallback }
      ? V extends undefined
        ? true
        : GitBooleanCallbackLiteral<V, P, BooleanSourceOf<D>>
      : D extends { parser: CompoundDecimalParser }
        ? V extends undefined
          ? true
          : CompoundDecimalLiteral<
              V,
              D['parser'],
              D extends { compoundLongBits: infer B extends 32 | 64 } ? B : 64,
              D extends { compoundNegatedOverflow: true } ? true : false
            >
        : D extends {
              parser: 'object-filter' | 'object-filter-auto';
            }
          ? V extends string
            ? ObjectFilterLiteral<
                V,
                D['parser'] extends 'object-filter-auto' ? true : false,
                D extends { negativeMagnitudes: true } ? true : false
              >
            : true
          : D extends { parser: infer F extends FastImportUnsignedParser }
            ? FastImportUnsignedLiteral<V, F>
            : D extends { parser: 'perl-int' | 'perl-int-gnu' }
              ? PerlIntegerLiteral<D, V>
              : D extends { parser: infer P extends StringCallbackParser }
                ? StringCallbackLiteral<V, P>
                : D extends { parser: 'shortlog-group' | 'pull-rebase' | 'fast-export-reencode' }
                  ? ParsedScalarLiteral<D, V>
                  : D extends { parser: 'expiry-date' }
                    ? V extends undefined
                      ? true
                      : ExpiryDateLiteral<V>
                    : D extends { parser: 'archive-virtual-file' }
                      ? ArchiveVirtualFileLiteral<V>
                      : D extends { parser: 'apply-directory' }
                        ? NormalizablePathLiteral<V>
                        : true;
type ParsedScalarLiteral<D extends OptionSpec, V> = V extends string
  ? string extends AsciiLower<V>
    ? true
    : D extends { parser: 'shortlog-group' }
      ? AsciiLower<V> extends 'author' | 'committer'
        ? true
        : V extends `trailer:${string}` | `format:${string}` | `${string}%${string}`
          ? true
          : false
      : D extends { parser: 'fast-export-reencode' }
        ? AsciiLower<V> extends '' | 'true' | 'false' | 'yes' | 'no' | 'on' | 'off' | 'abort'
          ? true
          : V extends `${'0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '+' | '-' | ' ' | '\t' | '\r' | '\n' | '\v' | '\f'}${string}`
            ? true // Git's integer language is validated at runtime, as for pull --rebase.
            : false
        : D extends { parser: 'pull-rebase' }
          ? AsciiLower<V> extends '' | 'true' | 'false' | 'yes' | 'no' | 'on' | 'off'
            ? true
            : V extends 'merges' | 'm' | 'interactive' | 'i'
              ? true
              : // Git's signed/base/unit integer language is checked at runtime.
                V extends `${'0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '+' | '-' | ' ' | '\t' | '\r' | '\n' | '\v' | '\f'}${string}`
                ? true
                : false
          : true
  : true;
type AllowedEnumLiteral<D extends OptionSpec, T extends readonly unknown[]> = D extends {
  parser: GitNumericParser;
  allowed: infer A extends readonly unknown[];
}
  ? T extends readonly [unknown, infer V]
    ? V extends undefined
      ? true
      : number extends TokenValue<T, D>
        ? true
        : TokenValue<T, D> extends A[number]
          ? true
          : false
    : true
  : D extends {
        caseInsensitive: true;
        allowed: infer A extends readonly unknown[];
      }
    ? T extends readonly [unknown, infer V]
      ? V extends undefined
        ? true
        : V extends string
          ? string extends AsciiLower<V>
            ? true
            : AsciiLower<V> extends A[number]
              ? true
              : false
          : V extends A[number]
            ? true
            : false
      : true
    : D extends { allowed: infer A extends readonly unknown[] }
      ? T extends readonly [unknown, infer V]
        ? V extends undefined
          ? true
          : string extends V
            ? true
            : [V] extends [A[number]]
              ? true
              : false
        : true
      : true;
type AllowedLiteral<D extends OptionSpec, T extends readonly unknown[]> = T extends readonly [
  unknown,
  infer V,
]
  ? ScalarLiteral<D, V> extends true
    ? AllowedEnumLiteral<D, T>
    : false
  : AllowedEnumLiteral<D, T>;
type CheckedTokenState<
  S,
  D extends OptionSpec,
  T extends readonly unknown[],
  Remaining extends readonly unknown[],
> = D extends { rejectedWhenReached: Evidence }
  ? InvalidPass
  : AllowedLiteral<D, T> extends true
    ? CheckedCallbackState<S, D, T, Remaining>
    : D extends { parserErrorKey: infer K extends string }
      ? Put<S, K, true>
      : InvalidPass;
type ParsingEnded<C extends GitCommandName, S> = S extends
  | { ended: true }
  | { literalOperands: true }
  ? true
  : Spec<C> extends { optionParsing: 'stop-at-operand' }
    ? S extends { operands: readonly [] }
      ? false
      : true
    : false;
type Digits<S extends string> = S extends ''
  ? true
  : S extends `${'0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'}${infer R}`
    ? Digits<R>
    : false;
type AppliedOption<
  S,
  D extends OptionSpec,
  T extends readonly unknown[],
  Remaining extends readonly unknown[],
> = D extends {
  effects: infer E extends NonNullable<OptionSpec['effects']>;
}
  ? Effects<CheckedTokenState<S, D, T, Remaining>, E>
  : CheckedTokenState<S, D, T, Remaining>;
type PositionedOption<
  S,
  D extends OptionSpec,
  T extends readonly unknown[],
  Remaining extends readonly unknown[],
> = D extends {
  consumesRest: true;
}
  ? [AppliedOption<S, D, T, Remaining>] extends [never]
    ? never
    : Put<AppliedOption<S, D, T, Remaining>, 'literalOperands', true>
  : AppliedOption<S, D, T, Remaining>;
type ApplyOption<
  S,
  D extends OptionSpec,
  T extends readonly unknown[],
  Remaining extends readonly unknown[],
  First extends boolean,
> = D extends { firstOnly: true }
  ? First extends true
    ? PositionedOption<S, D, T, Remaining>
    : never
  : PositionedOption<S, D, T, Remaining>;
type NumericValue<D extends OptionSpec, Text extends string> = D extends {
  parser: GitNumericParser;
}
  ? Text
  : Text extends `${infer N extends number}`
    ? N
    : number;
type ApplyNumeric<
  C extends GitCommandName,
  S,
  T,
  Remaining extends readonly unknown[],
  First extends boolean,
> = T extends readonly [`-${infer Text}`]
  ? (`${number}` extends Text ? true : `${bigint}` extends Text ? true : Digits<Text>) extends true
    ? NumericOption<C> extends { allowed: infer A extends readonly unknown[] }
      ? NumericValue<NumericOption<C>, Text> extends infer N
        ? (number extends N ? true : N extends A[number] ? true : false) extends true
          ? ApplyOption<S, NumericOption<C>, readonly [T[0], N], Remaining, First>
          : never
        : never
      : ApplyOption<
          S,
          NumericOption<C>,
          readonly [T[0], NumericValue<NumericOption<C>, Text>],
          Remaining,
          First
        >
    : never
  : S;
// Keep parser uncertainty separate from input unions: each source family must
// validate the whole tuple, and ordinary invalid union arms cannot disappear.
type IntegerProfiledOption<S, D extends OptionSpec> = S extends { integerProfile: 'decimal-cast' }
  ? D extends { parser: infer P extends GitIntegerParser }
    ? P extends { bits: 32 }
      ? P extends { nativeWidth: string }
        ? D
        : Omit<D, 'parser'> & { parser: P & { integerProfile: 'decimal-cast' } }
      : D
    : D
  : D;
type MagnitudeProfiledOption<S, D extends OptionSpec> = S extends { negativeMagnitudes: true }
  ? D extends { parser: infer P extends GitIntegerParser }
    ? P extends { negativeMagnitudes: false }
      ? D
      : Omit<D, 'parser'> & { parser: P & { negativeMagnitudes: true } }
    : D & { negativeMagnitudes: true }
  : D;
type WithDecimalWidth<
  P extends GitDecimalParser | GitTimestampParser,
  Bits extends 32 | 64,
> = P extends GitDecimalParser
  ? Omit<P, 'longBits'> & { longBits: Bits }
  : P extends GitTimestampParser
    ? Omit<P, 'longBits'> & { longBits: Bits }
    : never;
type DecimalProfiledOption<S, D extends OptionSpec> = S extends {
  decimalLongBits: infer Bits extends 32 | 64;
}
  ? D extends { parser: infer P extends GitDecimalParser | GitTimestampParser }
    ? Omit<D, 'parser'> & {
        parser: WithDecimalWidth<P, Bits> &
          (P extends { unsignedLong: true }
            ? S extends { compoundNegatedOverflow: true }
              ? { negateUnsignedOverflow: true }
              : {}
            : {});
      }
    : D extends { parser: CompoundDecimalParser }
      ? D & {
          compoundLongBits: Bits;
          compoundNegatedOverflow: S extends { compoundNegatedOverflow: true } ? true : false;
        }
      : D
  : D;
type CallbackProfiledOption<S, D extends OptionSpec> = D extends {
  parser: infer P extends GitTimestampParser & { nativeCallback: 'revision-age' };
}
  ? S extends { decimalCallbacks: { 'revision-age': 'legacy' } }
    ? Omit<D, 'parser'> & { parser: Omit<P, 'conversion'> & { conversion: 'atoi' } }
    : D
  : D extends {
        parser: infer P extends GitDecimalParser & { nativeCallback: GitDecimalCallback };
      }
    ? S extends { decimalCallbacks: infer F extends GitDecimalCallbacks }
      ? F[P['nativeCallback']] extends 'legacy'
        ? Omit<D, 'parser'> & { parser: LegacyGitDecimal<P> }
        : D
      : D
    : D;
/** Defer old string-option validation and effects until parsing ends. */
type ConflictProfiledOption<S, D extends OptionSpec> = S extends { conflictStyle: 'deferred' }
  ? D extends { nativeEnumCallback: 'conflict-style' }
    ? Omit<D, 'allowed' | 'effects'>
    : D
  : D;
/** A first --help selects git-help; command-specific conflict options are unknown there. */
type DispatcherProfiledOption<S, D extends OptionSpec> = S extends {
  argumentTokens: readonly [readonly ['--help'], ...unknown[]];
}
  ? D extends { nativeEnumCallback: 'conflict-style' }
    ? never
    : D extends { key: 'help'; firstOnly: true }
      ? Omit<D, 'firstOnly'>
      : D
  : D;
/** Apply one recorded boolean family to every callback in the same state walk. */
type BooleanProfiledOption<S, D extends OptionSpec> = S extends {
  booleanSource: infer P extends GitBooleanSource;
}
  ? D extends { parser: GitBooleanCallback }
    ? D & { booleanSource: P }
    : D
  : D;
type OrdinaryProfiledOption<S, D extends OptionSpec> = DispatcherProfiledOption<
  S,
  BooleanProfiledOption<
    S,
    ConflictProfiledOption<
      S,
      DecimalProfiledOption<
        S,
        CallbackProfiledOption<S, MagnitudeProfiledOption<S, IntegerProfiledOption<S, D>>>
      >
    >
  >
>;
/**
 * ApplyOption for a derived option spec. Passing the derived spec through `infer ... extends
 * OptionSpec` instead of as a constrained type argument spares the compiler from proving, while it
 * checks these declarations, that every ProfiledOption result is an OptionSpec; that proof
 * dominated the declaration check of the strict entry.
 */
type ApplySpec<
  S,
  D,
  T extends readonly unknown[],
  R extends readonly unknown[],
  F extends boolean,
> = [D] extends [infer P extends OptionSpec] ? ApplyOption<S, P, T, R, F> : never;
/** Preserve raw old string values only inside the explicitly selected timing walk. */
type ProfiledOption<S, D extends OptionSpec> = S extends { repackMaxPackSize: 'deferred' }
  ? OrdinaryProfiledOption<S, D> extends infer P extends OptionSpec
    ? P extends { nativeIntegerTiming: 'repack-max-pack-size' }
      ? P & { nativeIntegerDeferred: true }
      : P
    : never
  : OrdinaryProfiledOption<S, D>;
/** Preserve a failing repack flag-union arm through the complete parser walk. */
type ApplyRepackOption<
  S,
  D,
  T extends readonly unknown[],
  R extends readonly unknown[],
  First extends boolean,
> = D extends OptionSpec
  ? ApplySpec<S, ProfiledOption<S, D>, T, R, First> extends infer Next
    ? [Next] extends [never]
      ? InvalidPass
      : Next
    : InvalidPass
  : InvalidPass;
/** Preserve failed mode union arms instead of dropping an incompatible parser family. */
type ApplyLsTreeOption<
  S,
  D,
  T extends readonly unknown[],
  R extends readonly unknown[],
  F extends boolean,
> = D extends OptionSpec
  ? (
      S extends { parserExited: true }
        ? ApplySpec<S, ProfiledOption<S, D>, T, R, F>
        : S extends { lsTreeModes: 'bits' }
          ? D extends { nativeLsTreeModern: true }
            ? never
            : D extends { nativeLsTreeMode: true }
              ? ApplySpec<S, Omit<ProfiledOption<S, D>, 'modeGroup'>, T, R, F>
              : ApplySpec<S, ProfiledOption<S, D>, T, R, F>
          : ApplySpec<S, ProfiledOption<S, D>, T, R, F>
    ) extends infer Next
    ? [Next] extends [never]
      ? InvalidPass
      : Next
    : InvalidPass
  : InvalidPass;
/** Retain failed read-tree union arms, including legacy duplicate callbacks. */
type ApplyReadTreeOption<
  S,
  D,
  T extends readonly unknown[],
  R extends readonly unknown[],
  F extends boolean,
> = D extends OptionSpec
  ? (
      D extends { nativeReadTreeExclude: true }
        ? S extends { readTreeExclude: 'legacy' }
          ? S extends { readTreeExcludeSeen: true }
            ? never
            : ApplySpec<
                Put<S, 'readTreeExcludeSeen', true>,
                Omit<ProfiledOption<S, D>, 'checks' | 'allowed'>,
                T,
                R,
                F
              >
          : ApplySpec<S, ProfiledOption<S, D>, T, R, F>
        : ApplySpec<S, ProfiledOption<S, D>, T, R, F>
    ) extends infer Next
    ? [Next] extends [never]
      ? InvalidPass
      : Next
    : InvalidPass
  : InvalidPass;
// Preserve rejected ls-remote option arms until the whole command state is checked.
type ApplyLsRemoteOption<
  S,
  D,
  T extends readonly unknown[],
  R extends readonly unknown[],
  F extends boolean,
> = D extends OptionSpec
  ? ApplySpec<S, ProfiledOption<S, D>, T, R, F> extends infer Next
    ? [Next] extends [never]
      ? InvalidPass
      : Next
    : InvalidPass
  : InvalidPass;
// Preserve rejected cherry option arms until the whole command state is checked.
type ApplyCherryOption<
  S,
  D,
  T extends readonly unknown[],
  R extends readonly unknown[],
  F extends boolean,
> = D extends OptionSpec
  ? ApplySpec<S, ProfiledOption<S, D>, T, R, F> extends infer Next
    ? [Next] extends [never]
      ? InvalidPass
      : Next
    : InvalidPass
  : InvalidPass;
// Preserve rejected commit-tree option arms until the whole command state is checked.
type ApplyCommitTreeOption<
  S,
  D,
  T extends readonly unknown[],
  R extends readonly unknown[],
  F extends boolean,
> = D extends OptionSpec
  ? ApplySpec<S, ProfiledOption<S, D>, T, R, F> extends infer Next
    ? [Next] extends [never]
      ? InvalidPass
      : Next
    : InvalidPass
  : InvalidPass;
// Preserve rejected for-each-repo option arms until the whole command state is checked.
type ApplyForEachRepoOption<
  S,
  D,
  T extends readonly unknown[],
  R extends readonly unknown[],
  F extends boolean,
> = D extends OptionSpec
  ? ApplySpec<S, ProfiledOption<S, D>, T, R, F> extends infer Next
    ? [Next] extends [never]
      ? InvalidPass
      : Next
    : InvalidPass
  : InvalidPass;
// Preserve rejected mailinfo option arms until the whole command state is checked.
type ApplyMailinfoOption<
  S,
  D,
  T extends readonly unknown[],
  R extends readonly unknown[],
  F extends boolean,
> = D extends OptionSpec
  ? ApplySpec<S, ProfiledOption<S, D>, T, R, F> extends infer Next
    ? [Next] extends [never]
      ? InvalidPass
      : Next
    : InvalidPass
  : InvalidPass;
/** A forwarded operand starting with a dash becomes a child option, even after `--`. */
type ForwardedOperandRejected<C extends GitCommandName, S, V extends string> = Spec<C> extends {
  forwardedOperands: infer F;
}
  ? S extends { help: true } | { parserExited: true }
    ? false
    : F extends { firstForwarded: 1 }
      ? S extends { operands: readonly [] }
        ? false
        : ForwardedDashWord<V>
      : ForwardedDashWord<V>
  : false;
/** Git drops a leading `--` and still reads the next dash-prefixed word as an option. */
type LeadingSeparator<C extends GitCommandName, S, First extends boolean> = Spec<C> extends {
  leadingSeparatorOperand: unknown;
}
  ? First extends true
    ? Put<S, 'leadingSeparator', true>
    : S
  : S;
type LeadingSeparatorOperandRejected<
  C extends GitCommandName,
  S,
  V extends string,
> = Spec<C> extends {
  leadingSeparatorOperand: unknown;
}
  ? S extends { leadingSeparator: true; operands: readonly [] }
    ? S extends { help: true } | { parserExited: true }
      ? false
      : ForwardedDashWord<V>
    : false
  : false;
/** True when any member of `V` starts with a dash and is not a lone "-". */
type ForwardedDashWord<V extends string> = true extends DashWordMember<V> ? true : false;
type DashWordMember<V extends string> = V extends `-${infer Rest}`
  ? Rest extends ''
    ? false
    : true
  : false;
/**
 * cobra (git-lfs) parses every flag before it runs or prints help, so an operand starting
 * with a dash before `--` is read as a flag whatever words precede it.
 */
type CobraDashOperandRejected<
  C extends GitCommandName,
  S,
  V extends string,
> = C extends `lfs${string}`
  ? Spec<C> extends { optionParsing: 'none' }
    ? false
    : ParsingEnded<C, S> extends true
      ? false
      : ForwardedDashWord<V>
  : false;
type ApplyToken<
  C extends GitCommandName,
  S,
  T,
  Remaining extends readonly unknown[],
  First extends boolean,
  O = Options<C>,
> = T extends readonly ['--']
  ? (
      '--end-of-options' extends keyof O
        ? O['--end-of-options'] extends { laterDashDash: 'operand' }
          ? ParsingEnded<C, S>
          : S extends { ended: true }
            ? true
            : false
        : ParsingEnded<C, S>
    ) extends true
    ? never
    : LeadingSeparator<C, Put<Put<S, 'ended', true>, 'hasSeparator', true>, First>
  : T extends { operand: infer V extends string }
    ? ForwardedOperandRejected<C, S, V> extends true
      ? never
      : LeadingSeparatorOperandRejected<C, S, V> extends true
        ? never
        : CobraDashOperandRejected<C, S, V> extends true
          ? never
          : S extends { operands: infer P extends readonly string[] }
            ? PutAll<
                S,
                {
                  operands: readonly [...P, V];
                  operandLast: V;
                  operand1: P extends readonly [string]
                    ? V
                    : S extends { operand1: infer Second }
                      ? Second
                      : undefined;
                  operand0: P extends readonly []
                    ? V
                    : S extends { operand0: infer F }
                      ? F
                      : string;
                } & OperandList<S, V>
              >
            : never
    : T extends readonly ['--end-of-options']
      ? OperandEndOfOptions<S, O> extends true
        ? PutAll<S, { literalOperands: true; operandEndOfOptions: true }>
        : ParsingEnded<C, S> extends true
          ? never
          : ApplyOptionToken<C, S, T, Remaining, First, O>
      : ParsingEnded<C, S> extends true
        ? never
        : ApplyOptionToken<C, S, T, Remaining, First, O>;
/**
 * The revision parser's own --end-of-options after the first operand (bundle create): once,
 * before any separator.
 */
type OperandEndOfOptions<S, O> = O extends { '--end-of-options': { afterOperand: true } }
  ? S extends { ended: true } | { operandEndOfOptions: true } | { operands: readonly [] }
    ? false
    : true
  : false;
type ApplyOptionToken<
  C extends GitCommandName,
  S,
  T,
  Remaining extends readonly unknown[],
  First extends boolean,
  O,
> = T extends readonly [infer K extends keyof O, ...unknown[]]
  ? O[K] extends infer D extends OptionSpec
    ? C extends 'ls-tree'
      ? ApplyLsTreeOption<S, D, T, Remaining, First>
      : C extends 'read-tree'
        ? ApplyReadTreeOption<S, D, T, Remaining, First>
        : C extends 'ls-remote'
          ? ApplyLsRemoteOption<S, D, T, Remaining, First>
          : C extends 'cherry'
            ? ApplyCherryOption<S, D, T, Remaining, First>
            : C extends 'commit-tree'
              ? ApplyCommitTreeOption<S, D, T, Remaining, First>
              : C extends 'for-each-repo'
                ? ApplyForEachRepoOption<S, D, T, Remaining, First>
                : C extends 'mailinfo'
                  ? ApplyMailinfoOption<S, D, T, Remaining, First>
                  : C extends 'repack'
                    ? ApplyRepackOption<S, D, T, Remaining, First>
                    : ApplySpec<S, ProfiledOption<S, D>, T, Remaining, First>
    : never
  : T extends readonly [infer K]
    ? [Extract<K, DocumentationFlag>] extends [never]
      ? ApplyNumeric<C, S, T, Remaining, First>
      : never
    : ApplyNumeric<C, S, T, Remaining, First>;
type ExitFlag<C extends GitCommandName, First extends boolean> = Spec<C> extends {
  parserExit: { flags: readonly (infer Flag)[] };
}
  ? First extends true
    ? Spec<C> extends { parserExit: { exceptFirst: readonly (infer Excluded)[] } }
      ? Exclude<Flag, Excluded>
      : Flag
    : Flag
  : never;
type SingleWordExit<C extends GitCommandName> =
  Spec<C> extends {
    parserExit: { singleWordExits: readonly unknown[]; firstPassOptions: readonly string[] };
  }
    ? never
    : Spec<C> extends { parserExit: { singleWordExits: readonly (infer F)[] } }
      ? F
      : never;
type IsSingleWordExit<
  C extends GitCommandName,
  A extends readonly unknown[],
  First extends boolean,
> = First extends true
  ? [A] extends [readonly [readonly [SingleWordExit<C>]]]
    ? true
    : false
  : false;
type FirstWordExit<C extends GitCommandName> =
  Spec<C> extends {
    parserExit: { firstWordExits: readonly (infer F)[] };
  }
    ? F
    : never;
type IsFirstWordExit<
  C extends GitCommandName,
  A extends readonly unknown[],
  First extends boolean,
> = First extends true
  ? [A] extends [readonly [infer H, ...unknown[]]]
    ? [H] extends [readonly [FirstWordExit<C>] | { readonly operand: FirstWordExit<C> }]
      ? true
      : false
    : false
  : false;
type State<
  C extends GitCommandName,
  A extends readonly unknown[],
  S = Put<Initial<C>, 'argumentTokens', A>,
  First extends boolean = true,
  O = Options<C>,
> = [S] extends [never]
  ? never
  : S extends InvalidPass
    ? S
    : S extends { parserExited: true }
      ? S
      : IsFirstWordExit<C, A, First> extends true
        ? Put<S, 'parserExited', true>
        : IsSingleWordExit<C, A, First> extends true
          ? Put<S, 'parserExited', true>
          : A extends readonly [infer H, ...infer Rest]
            ? H extends readonly [ExitFlag<C, First>]
              ? ParsingEnded<C, S> extends true
                ? never
                : Put<S, 'parserExited', true>
              : State<
                  C,
                  Rest,
                  ApplyToken<
                    C,
                    MarkOption<
                      C,
                      '$remaining' extends ReadStateKeys<C> ? Put<S, '$remaining', Rest> : S,
                      H
                    >,
                    H,
                    Rest,
                    First,
                    O
                  >,
                  false,
                  O
                >
            : S;
/**
 * Record the operands before an option word, or a lone "-" operand, that precedes "--":
 * setup_revisions takes every word after the first non-revision word as a path and dies on a
 * later option word. After --ignore-missing or --walk-reflogs a later word may not become a
 * path, so the record stops there; a state that may hold either option also keeps its record.
 */
type MarkOption<
  C extends GitCommandName,
  S,
  H,
> = 'operandsBeforeLastOption' extends ReadStateKeys<C>
  ? S extends { ended: true }
    ? S
    : MayStopMarking<S> extends true
      ? S
      : [H] extends [{ operand: infer V }]
        ? [V] extends ['-']
          ? MarkedOperands<S>
          : S
        : H extends readonly ['--']
          ? S
          : H extends readonly [string, ...unknown[]]
            ? MarkedOperands<S>
            : S
  : S;
type MarkedOperands<S> = Put<
  S,
  'operandsBeforeLastOption',
  S extends { operandsBeforeSeparator: infer P } ? P : readonly []
>;
type MayStopMarking<S> = S extends { 'ignore-missing': infer V }
  ? true extends V
    ? true
    : S extends { 'walk-reflogs': infer W }
      ? true extends W
        ? true
        : false
      : false
  : S extends { 'walk-reflogs': infer W }
    ? true extends W
      ? true
      : false
    : false;
/** A bad reached callback stays invalid even when another input-union arm exits. */
type InvalidPass = { invalidParserPass: true };
type RemainingOptions<C extends GitCommandName> =
  Spec<C> extends { parserExit: { remainingOptions: infer O } } ? O : never;
type OperandTokens<R extends readonly string[]> = { [I in keyof R]: { operand: R[I] } };
type OperandInitial<C extends GitCommandName, R extends readonly string[], S> = Spec<C> extends {
  parserExit: { remainingOperands: 'drop-leading-dashdash' };
}
  ? R extends readonly ['--', ...unknown[]]
    ? Put<Put<Put<S, 'literalOperands', true>, 'ended', true>, 'hasSeparator', true>
    : Put<S, 'literalOperands', true>
  : Put<S, 'literalOperands', true>;
// The operand consumer can recognize a boundary independently of parse-options.
// Reset only examines argv[0..1]; checkout scans for the first retained --.
type SplitOperandWords<
  R extends readonly string[],
  Max,
  Before extends readonly string[] = readonly [],
> = R extends readonly [infer H extends string, ...infer Rest extends readonly string[]]
  ? H extends '--'
    ? { before: Before; after: Rest }
    : Before['length'] extends Max
      ? { before: readonly [...Before, H, ...Rest] }
      : SplitOperandWords<Rest, Max, readonly [...Before, H]>
  : { before: Before };
type OperandWordState<C extends GitCommandName, R extends readonly string[], S> = Spec<C> extends {
  parserExit: { remainingSeparator: infer Separator };
}
  ? SplitOperandWords<R, Separator extends { maxIndex: infer Max } ? Max : never> extends infer P
    ? P extends {
        before: infer Before extends readonly string[];
        after: infer After extends readonly string[];
      }
      ? State<
          C,
          OperandTokens<After>,
          Put<Put<State<C, OperandTokens<Before>, S>, 'ended', true>, 'hasSeparator', true>
        >
      : P extends { before: infer Before extends readonly string[] }
        ? State<C, OperandTokens<Before>, S>
        : InvalidPass
    : InvalidPass
  : State<C, OperandTokens<R>, S>;
/** Preserve the original tuple and selected profiles while replaying terminal operands. */
type OperandPassState<
  C extends GitCommandName,
  E extends readonly unknown[],
  R extends readonly string[],
  InitialState,
> = State<C, E, InitialState> extends infer S
  ? [S] extends [never]
    ? InvalidPass
    : OperandWordState<
        C,
        Spec<C> extends { parserExit: { remainingOperands: 'drop-leading-dashdash' } }
          ? R extends readonly ['--', ...infer Rest extends string[]]
            ? Rest
            : R
          : R,
        OperandInitial<C, R, S>
      >
  : InvalidPass;
/** Carry the original arguments and selected source/ABI traits through partition replay. */
type RevisionPassState<
  C extends GitCommandName,
  E extends readonly unknown[],
  R extends readonly string[],
  InitialState,
> = RevisionParserPass<Spec<C>, R> extends infer P
  ? P extends { tokens: infer T extends readonly unknown[] }
    ? State<C, T, State<C, E, InitialState>, true, RemainingOptions<C>> extends infer S
      ? [S] extends [never]
        ? InvalidPass
        : P extends { exited: true }
          ? PartitionRulesValid<C, S> extends true
            ? FirstPassRulesValid<C, S> extends true
              ? S & { parserExited: true }
              : InvalidPass
            : InvalidPass
          : S
      : InvalidPass
    : P extends { dynamic: true }
      ? FirstPassRulesValid<C, State<C, E, InitialState>> extends true
        ? { parserExited: true }
        : InvalidPass
      : InvalidPass
  : InvalidPass;
/** Rules listed in parserExit.firstPassRules, in rule order. */
type RulesWithIds<R, Id> = R extends readonly [infer H extends Constraint, ...infer Rest]
  ? H extends { id: Id }
    ? readonly [H, ...RulesWithIds<Rest, Id>]
    : RulesWithIds<Rest, Id>
  : readonly [];
/** Checks between the option pass and the revision parser hold before its completion exit. */
type FirstPassRulesValid<C extends GitCommandName, S> = Spec<C> extends {
  parserExit: { firstPassRules: readonly (infer Id)[] };
}
  ? CheckRules<S, RulesWithIds<Spec<C>['rules'], Id>>
  : true;
/** Rules that read only a partitioned operand key run before the revision parser can exit. */
type PartitionRuleKeysOnly<H, K extends string> = H extends
  | { keys: unknown }
  | { others: unknown }
  | { guard: unknown }
  ? false
  : H extends { when: readonly (infer P)[] }
    ? [P] extends [{ key: K }]
      ? H extends { key: infer X }
        ? [X] extends [K]
          ? true
          : false
        : true
      : false
    : H extends { key: K }
      ? true
      : false;
type PartitionRules<R, K extends string> = R extends readonly [
  infer H extends Constraint,
  ...infer Rest,
]
  ? PartitionRuleKeysOnly<H, K> extends true
    ? readonly [H, ...PartitionRules<Rest, K>]
    : PartitionRules<Rest, K>
  : readonly [];
type PartitionRulesValid<C extends GitCommandName, S> = Spec<C> extends {
  parserExit: { remainingPartition: { operandKey: infer K extends string } };
}
  ? CheckRules<S, PartitionRules<Spec<C>['rules'], K>>
  : true;
type RemainingState<
  C extends GitCommandName,
  E extends readonly unknown[],
  R extends readonly string[],
  InitialState,
> = Spec<C> extends { parserExit: { remainingOperands: string } }
  ? OperandPassState<C, E, R, InitialState>
  : Spec<C> extends { parserExit: { remainingPartition: unknown } }
    ? PartitionRemaining<Spec<C>, R> extends infer P
      ? P extends { words: infer W extends readonly string[]; state: infer X }
        ? RevisionPassState<C, E, W, InitialState & X>
        : P extends { dynamic: true }
          ? { parserExited: true }
          : InvalidPass
      : InvalidPass
    : RevisionPassState<C, E, R, InitialState>;
/** Both parser passes carry the same original inputs and independently selected traits. */
type ParsedPassState<
  C extends GitCommandName,
  A extends readonly unknown[],
  Pass,
  InitialState,
> = Pass extends { delegated: true }
  ? State<C, A, InitialState>
  : Pass extends { exited: true; tokens: infer T extends readonly unknown[] }
    ? [State<C, InitialParserInputs<Spec<C>, A, T>, InitialState>] extends [never]
      ? InvalidPass
      : State<C, InitialParserInputs<Spec<C>, A, T>, InitialState>
    : Pass extends {
          exited: false;
          tokens: infer E extends readonly unknown[];
          remaining: infer R extends readonly string[];
        }
      ? Spec<C> extends { conditionalCommand: unknown }
        ? InitialState & { repositoryDependent: true }
        : RemainingState<C, InitialParserInputs<Spec<C>, A, E>, R, InitialState>
      : Pass extends { exited: 'invalid' }
        ? InvalidPass
        : Pass extends { exited: 'dynamic' }
          ? { parserExited: true }
          : InvalidPass;
/** Initial projection preserves all scalar and ABI traits before residual replay. */
type CommandState<
  C extends GitCommandName,
  A extends readonly unknown[],
  InitialState = Put<Initial<C>, 'argumentTokens', A>,
> = Spec<C> extends { parserExit: { firstPassOptions: readonly string[] } }
  ? ParsedPassState<
      C,
      A,
      InitialParserPass<Spec<C>, A, InitialState extends { firstPassEmpty: false } ? false : true>,
      InitialState
    > extends infer S
    ? [Extract<S, InvalidPass>] extends [never]
      ? S
      : never
    : never
  : State<C, A, InitialState> extends infer S
    ? [Extract<S, InvalidPass>] extends [never]
      ? S
      : never
    : never;
type ProfiledConstraint<S, R extends Constraint> = R extends {
  kind: 'scalar';
  key: string;
  parser: infer P;
}
  ? P extends GitNumericParser
    ? ProfiledOption<S, { key: R['key']; value: 'string'; parser: P }> extends { parser: infer Q }
      ? Omit<R, 'parser'> & { parser: Q }
      : R
    : S extends { negativeMagnitudes: true }
      ? R & { negativeMagnitudes: true }
      : R
  : R;
/** An input union is safe only when every non-exiting state satisfies each rule. */
type RuleStateValid<S, H extends Constraint> = S extends
  | { parserExited: true }
  | { repositoryDependent: true }
  | (H extends { beforeHelp: true } ? never : { help: true })
  ? true
  : S extends ConstraintRequirement<S, ProfiledConstraint<S, H>>
    ? true
    : false;
/** Help bypasses final rules, except those Git checks before it reaches the help word. */
type HelpExit<C extends GitCommandName, S, A> = [
  Extract<Spec<C>['rules'][number], { beforeHelp: true }>,
] extends [never]
  ? A
  : CheckRules<S, Spec<C>['rules']> extends true
    ? A
    : never;
// Evaluate one rule at a time without forming a Cartesian union of all rules.
type CheckRules<S, R extends readonly Constraint[]> = R extends readonly [
  infer H extends Constraint,
  ...infer Rest extends readonly Constraint[],
]
  ? H extends { nativeWhatchangedOptIn: true } | { nativePackRedundantOptIn: true }
    ? CheckRules<S, Rest>
    : H extends { nativeEmptyPickaxe: true }
      ? S extends { emptyPickaxeRejected: true }
        ? false extends RuleStateValid<S, H>
          ? false
          : CheckRules<S, Rest>
        : CheckRules<S, Rest>
      : InactiveForbid<S, H> extends true
        ? CheckRules<S, Rest>
        : false extends RuleStateValid<S, H>
          ? false
          : CheckRules<S, Rest>
  : true;
/**
 * A forbid rule whose first predicate needs a key that no state member has set cannot refuse, so
 * its requirement is not built (the --end-of-options rules, for example, cost nothing without the
 * marker).
 */
type InactiveForbid<S, H> = H extends {
  kind: 'forbid';
  when: readonly [{ key: infer K extends string; test: 'active' }, ...unknown[]];
}
  ? [S] extends [{ readonly [P in K]?: undefined | false }]
    ? true
    : false
  : false;
type CheckedLegacyIntegerArguments<
  C extends GitCommandName,
  A extends readonly unknown[],
  IntegerProfile extends 'bounded' | 'decimal-cast' = 'decimal-cast',
  Negative extends boolean = false,
  LongBits extends 32 | 64 = 64,
  Callbacks extends GitDecimalCallbacks = {},
  CompoundOverflow extends boolean = false,
  EmptyRegistered extends boolean = true,
  S = CommandState<
    C,
    A,
    ProfileInitial<
      C,
      A,
      {
        integerProfile: IntegerProfile;
        negativeMagnitudes: Negative;
        decimalLongBits: LongBits;
        decimalCallbacks: Callbacks;
      }
    > & { compoundNegatedOverflow: CompoundOverflow; firstPassEmpty: EmptyRegistered }
  >,
> = [S] extends [never]
  ? never
  : [S] extends [{ help: true } | { parserExited: true } | { repositoryDependent: true }]
    ? HelpExit<C, S, A>
    : CheckRules<S, Spec<C>['rules']> extends true
      ? A
      : never;
type CheckedIntegerAlternativesAtWidth<
  C extends GitCommandName,
  A extends readonly unknown[],
  Bits extends 32 | 64,
> = [CheckedLegacyIntegerArguments<C, A, 'decimal-cast', false, Bits>] extends [never]
  ? [CheckedLegacyIntegerArguments<C, A, 'bounded', true, Bits>] extends [never]
    ? CheckedLegacyIntegerArguments<C, A, 'decimal-cast', true, Bits>
    : A
  : A;
/** Only an initial table containing --empty can differ between these source profiles. */
type RelevantEmptyProfile<
  C extends GitCommandName,
  EmptyRegistered extends boolean,
> = Spec<C> extends { parserExit: { firstPassOptions: readonly (infer Flag)[] } }
  ? '--empty' extends Flag
    ? EmptyRegistered
    : true
  : true;
/** Discover candidate traits from the words consumed by the two parser passes. */
type TraitArguments<
  C extends GitCommandName,
  A extends readonly unknown[],
  EmptyRegistered extends boolean = boolean,
> = number extends A['length']
  ? A
  : Spec<C> extends { conditionalCommand: unknown }
    ? readonly []
    : Spec<C> extends { parserExit: { remainingOptions: unknown } }
      ? InitialParserPass<Spec<C>, A, RelevantEmptyProfile<C, EmptyRegistered>> extends infer P
        ? P extends { delegated: true }
          ? A
          : P extends { exited: true; tokens: infer T extends readonly unknown[] }
            ? T
            : P extends {
                  tokens: infer E extends readonly unknown[];
                  remaining: infer R extends readonly string[];
                }
              ? Spec<C> extends { parserExit: { remainingOperands: string } }
                ? E
                : PartitionRemaining<Spec<C>, R> extends {
                      words: infer W extends readonly string[];
                    }
                  ? RevisionParserPass<Spec<C>, W> extends {
                      tokens: infer T extends readonly unknown[];
                    }
                    ? readonly [...E, ...T]
                    : E
                  : E
              : A
        : A
      : A;
/** Avoid replaying a whole tuple for a width that cannot change callback state. */
type DecimalWidthChanges<
  C extends GitCommandName,
  A extends readonly unknown[],
  F extends GitDecimalCallbacks = {},
> = DecimalWidthChangesRaw<C, TraitArguments<C, A>, F>;
type DecimalWidthChangesRaw<
  C extends GitCommandName,
  A extends readonly unknown[],
  F extends GitDecimalCallbacks = {},
> = A extends readonly [infer T, ...infer Rest]
  ? T extends readonly [infer K extends keyof Options<C>, ...unknown[]]
    ? CallbackProfiledOption<
        { decimalCallbacks: F },
        Extract<Options<C>[K], OptionSpec>
      > extends infer D extends OptionSpec
      ? D extends {
          parser: infer P extends (GitDecimalParser | GitTimestampParser) & {
            conversion: 'cast' | 'atoi' | 'prefix-cast';
          };
        }
        ? GitNumericValue<
            T extends readonly [unknown, infer V] ? V : DefaultValue<D>,
            P
          > extends infer Wide
          ? GitNumericValue<
              T extends readonly [unknown, infer V] ? V : DefaultValue<D>,
              WithDecimalWidth<P, 32>
            > extends infer Narrow
            ? [Wide] extends [Narrow]
              ? [Narrow] extends [Wide]
                ? DecimalWidthChangesRaw<C, Rest, F>
                : true
              : true
            : never
          : never
        : D extends { parser: CompoundDecimalParser }
          ? CompoundDecimalLiteral<
              T extends readonly [unknown, infer V] ? V : DefaultValue<D>,
              D['parser'],
              64
            > extends CompoundDecimalLiteral<
              T extends readonly [unknown, infer V] ? V : DefaultValue<D>,
              D['parser'],
              32
            >
            ? DecimalWidthChangesRaw<C, Rest, F>
            : true
          : DecimalWidthChangesRaw<C, Rest, F>
      : false
    : DecimalWidthChangesRaw<C, Rest, F>
  : false;
type CheckedIntegerAlternatives<
  C extends GitCommandName,
  A extends readonly unknown[],
> = TupleIntegerTraits<C, A> extends true
  ? [CheckedIntegerAlternativesAtWidth<C, A, 64>] extends [never]
    ? DecimalWidthChanges<C, A> extends true
      ? CheckedIntegerAlternativesAtWidth<C, A, 32>
      : never
    : A
  : DecimalWidthChanges<C, A> extends true
    ? CheckedLegacyIntegerArguments<C, A, 'bounded', false, 32>
    : never;
type TupleCallbacks<
  C extends GitCommandName,
  A extends readonly unknown[],
  EmptyRegistered extends boolean = boolean,
> = TupleCallbacksRaw<C, TraitArguments<C, A, EmptyRegistered>>;
type TupleCallbacksRaw<
  C extends GitCommandName,
  A extends readonly unknown[],
> = A extends readonly [infer T, ...infer Rest]
  ? T extends readonly [infer K extends keyof Options<C>, ...unknown[]]
    ? Options<C>[K] extends {
        parser: {
          kind: 'decimal' | 'timestamp';
          nativeCallback: infer F extends GitDecimalCallback;
        };
      }
      ? F | TupleCallbacksRaw<C, Rest>
      : TupleCallbacksRaw<C, Rest>
    : TupleCallbacksRaw<C, Rest>
  : never;
type CallbackChoices<K extends GitDecimalCallback> = ('revision-age' extends K
  ? { 'revision-age': 'modern' } | { 'revision-age': 'legacy' }
  : {}) &
  ('unified-context' extends K
    ? { 'unified-context': 'modern' } | { 'unified-context': 'legacy' }
    : {}) &
  ('revision-count' extends K
    ? { 'revision-count': 'modern' } | { 'revision-count': 'legacy' }
    : {}) &
  ('strip-count' extends K ? { 'strip-count': 'modern' } | { 'strip-count': 'legacy' } : {}) &
  ('daemon-count' extends K ? { 'daemon-count': 'modern' } | { 'daemon-count': 'legacy' } : {}) &
  ('daemon-timeout' extends K
    ? { 'daemon-timeout': 'modern' } | { 'daemon-timeout': 'legacy' }
    : {}) &
  ('daemon-init-timeout' extends K
    ? { 'daemon-init-timeout': 'modern' } | { 'daemon-init-timeout': 'legacy' }
    : {});
/** Source-family alternatives are relevant only to schema integers and object filters. */
type TupleIntegerTraits<
  C extends GitCommandName,
  A extends readonly unknown[],
  EmptyRegistered extends boolean = boolean,
> = TupleIntegerTraitsRaw<C, TraitArguments<C, A, EmptyRegistered>>;
type TupleIntegerTraitsRaw<
  C extends GitCommandName,
  A extends readonly unknown[],
> = A extends readonly [infer T, ...infer Rest]
  ? T extends readonly [infer K extends keyof Options<C>, ...unknown[]]
    ? Options<C>[K] extends { parser: infer P }
      ? P extends { kind: 'integer' } | 'object-filter' | 'object-filter-auto'
        ? true
        : TupleIntegerTraitsRaw<C, Rest>
      : TupleIntegerTraitsRaw<C, Rest>
    : TupleIntegerTraitsRaw<C, Rest>
  : false;
type CheckedCallbackWidth<
  C extends GitCommandName,
  A extends readonly unknown[],
  F extends GitDecimalCallbacks,
  Bits extends 32 | 64,
> = [CheckedLegacyIntegerArguments<C, A, 'bounded', false, Bits, F>] extends [never]
  ? TupleIntegerTraits<C, A> extends true
    ? [CheckedLegacyIntegerArguments<C, A, 'decimal-cast', false, Bits, F>] extends [never]
      ? [CheckedLegacyIntegerArguments<C, A, 'bounded', true, Bits, F>] extends [never]
        ? CheckedLegacyIntegerArguments<C, A, 'decimal-cast', true, Bits, F>
        : A
      : A
    : never
  : A;
type CheckedCallbackChoice<
  C extends GitCommandName,
  A extends readonly unknown[],
  F extends GitDecimalCallbacks,
> = F extends unknown
  ? Extract<F[keyof F], 'legacy'> extends never
    ? never
    : [CheckedCallbackWidth<C, A, F, 64>] extends [never]
      ? DecimalWidthChanges<C, A, F> extends true
        ? CheckedCallbackWidth<C, A, F, 32>
        : never
      : A
  : never;
/** Detect compound callbacks without replaying unrelated numeric families. */
type TupleUsesCompound<
  C extends GitCommandName,
  A extends readonly unknown[],
> = TupleUsesCompoundRaw<C, TraitArguments<C, A>>;
type TupleUsesCompoundRaw<
  C extends GitCommandName,
  A extends readonly unknown[],
> = A extends readonly [infer T, ...infer Rest]
  ? T extends readonly [infer K extends keyof Options<C>, ...unknown[]]
    ? Options<C>[K] extends {
        parser: CompoundDecimalParser | (GitDecimalParser & { unsignedLong: true });
      }
      ? true
      : TupleUsesCompoundRaw<C, Rest>
    : TupleUsesCompoundRaw<C, Rest>
  : false;
/** One consistent overflow and long-width implementation governs the complete tuple. */
type CompoundOverflowAxes<
  C extends GitCommandName,
  A extends readonly unknown[],
  I extends 'bounded' | 'decimal-cast',
  N extends boolean,
  B extends 32 | 64,
  F extends GitDecimalCallbacks,
> = I extends unknown
  ? N extends unknown
    ? B extends unknown
      ? F extends unknown
        ? CheckedLegacyIntegerArguments<C, A, I, N, B, F, true>
        : never
      : never
    : never
  : never;
/** Keep generic arrays lazy; only concrete compound tuples add the observed overflow alternative. */
type CheckedCompoundOverflow<
  C extends GitCommandName,
  A extends readonly unknown[],
> = A extends readonly [unknown, ...unknown[]]
  ? TupleUsesCompound<C, A> extends true
    ? CompoundOverflowAxes<
        C,
        A,
        TupleIntegerTraits<C, A> extends true ? 'bounded' | 'decimal-cast' : 'bounded',
        TupleIntegerTraits<C, A> extends true ? false | true : false,
        32 | 64,
        CallbackChoices<TupleCallbacks<C, A>>
      >
    : never
  : never;
type CheckedNumericAlternatives<C extends GitCommandName, A extends readonly unknown[]> = [
  CheckedIntegerAlternatives<C, A>,
] extends [never]
  ? [TupleCallbacks<C, A>] extends [never]
    ? CheckedCompoundOverflow<C, A>
    : [CheckedCallbackChoice<C, A, CallbackChoices<TupleCallbacks<C, A>>>] extends [never]
      ? CheckedCompoundOverflow<C, A>
      : A
  : A;
/** The old string callback validates only the last stored value after parsing. */
type DeferredConflictValid<S> = S extends { conflict: infer V }
  ? string extends V
    ? true
    : V extends object
      ? true
      : [V] extends ['merge' | 'diff3' | 'zdiff3' | undefined]
        ? true
        : false
  : true;
/** The old parser applies the implied merge after consuming all options. */
type DeferredConflictFinalState<S> = S extends { conflict: infer V }
  ? [V] extends [undefined]
    ? S
    : Put<S, 'merge', true>
  : S;
/** Help stops before final value validation; ordinary tuples keep all final rules. */
type DeferredConflictResult<C extends GitCommandName, A extends readonly unknown[], S> = [
  S,
] extends [never]
  ? never
  : [S] extends [{ help: true } | { parserExited: true } | { repositoryDependent: true }]
    ? HelpExit<C, S, A>
    : DeferredConflictValid<S> extends true
      ? CheckRules<DeferredConflictFinalState<S>, Spec<C>['rules']> extends true
        ? A
        : never
      : never;
// Each parser family is applied to the entire tuple, preserving invalid union arms.
type DeferredConflictAlternatives<
  C extends GitCommandName,
  A extends readonly unknown[],
  I extends 'bounded' | 'decimal-cast' = 'bounded' | 'decimal-cast',
  N extends boolean = false | true,
  B extends 32 | 64 = 32 | 64,
  F extends GitDecimalCallbacks = CallbackChoices<TupleCallbacks<C, A>>,
> = I extends unknown
  ? N extends unknown
    ? B extends unknown
      ? F extends unknown
        ? DeferredConflictResult<
            C,
            A,
            CommandState<
              C,
              A,
              ProfileInitial<
                C,
                A,
                {
                  integerProfile: I;
                  negativeMagnitudes: N;
                  decimalLongBits: B;
                  decimalCallbacks: F;
                  conflictStyle: 'deferred';
                }
              >
            >
          >
        : never
      : never
    : never
  : never;
/** An explicit immediate profile cannot accept a tuple only valid under deferred timing. */
type ConflictArgumentsFallback<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx,
> = Ctx extends { conflictStyle: 'immediate' }
  ? never
  : Extract<Options<C>[keyof Options<C>], { nativeEnumCallback: 'conflict-style' }> extends never
    ? never
    : DeferredConflictAlternatives<C, A>;
/** Check the normal parser family and existing numeric whole-tuple alternatives. */
type CheckedLocalParserArguments<
  C extends GitCommandName,
  A extends readonly unknown[],
> = number extends A['length']
  ? A
  : [CommandState<C, A>] extends [never]
    ? CheckedNumericAlternatives<C, A>
    : CommandState<C, A> extends
          | { help: true }
          | { parserExited: true }
          | { repositoryDependent: true }
      ? HelpExit<C, CommandState<C, A>, A>
      : CheckRules<CommandState<C, A>, Spec<C>['rules']> extends true
        ? A
        : CheckedNumericAlternatives<C, A>;
/** Keep the established numeric/conflict validation path for all unaffected tuples. */
type ExistingLocalProfiles<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = Ctx extends { conflictStyle: 'deferred' }
  ? Extract<Options<C>[keyof Options<C>], { nativeEnumCallback: 'conflict-style' }> extends never
    ? [CheckedLocalParserArguments<C, A>] extends [never]
      ? CombinedArgumentsFallback<C, A, Ctx>
      : A
    : CombinedArgumentsFallback<C, A, Ctx>
  : [CheckedLocalParserArguments<C, A>] extends [never]
    ? CombinedArgumentsFallback<C, A, Ctx>
    : A;
/** Preserve one numeric implementation while projecting the older initial option set. */
type OldEmptyAxes<
  C extends GitCommandName,
  A extends readonly unknown[],
  I extends 'bounded' | 'decimal-cast',
  N extends boolean,
  B extends 32 | 64,
  F extends GitDecimalCallbacks,
> = I extends unknown
  ? N extends unknown
    ? B extends unknown
      ? F extends unknown
        ? CheckedLegacyIntegerArguments<C, A, I, N, B, F, false, false>
        : never
      : never
    : never
  : never;
/** Only a concrete cherry-pick tuple with an actual early exit gains an older option-set alternative. */
type CheckedOldEmptyPass<
  C extends GitCommandName,
  A extends readonly unknown[],
> = C extends 'cherry-pick'
  ? A extends readonly [unknown, ...unknown[]]
    ? InitialParserPass<Spec<C>, A, false> extends { exited: true }
      ? OldEmptyAxes<
          C,
          A,
          TupleIntegerTraits<C, A, false> extends true ? 'bounded' | 'decimal-cast' : 'bounded',
          TupleIntegerTraits<C, A, false> extends true ? false | true : false,
          TupleIntegerTraits<C, A, false> extends true
            ? 32 | 64
            : [TupleCallbacks<C, A, false>] extends [never]
              ? 64
              : 32 | 64,
          CallbackChoices<TupleCallbacks<C, A, false>>
        >
      : never
    : never
  : never;
/** Explicitly pinned modern contexts cannot borrow the old --empty initial-pass behavior. */
type InitialLocalProfiles<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = Ctx extends { firstPassEmpty: false }
  ? [CheckedOldEmptyPass<C, A>] extends [never]
    ? ExistingLocalProfiles<C, A, Ctx>
    : A
  : [ExistingLocalProfiles<C, A, Ctx>] extends [never]
    ? Ctx extends { firstPassEmpty: true }
      ? never
      : CheckedOldEmptyPass<C, A>
    : A;
/** Native-oracle fixtures may pin callback families instead of borrowing older parsing rules. */
type PinnedCallbackArguments<
  C extends GitCommandName,
  A extends readonly unknown[],
  F extends GitDecimalCallbacks,
  Ctx extends CommandGrammarContext,
  S = CommandState<C, A, Put<Initial<C>, 'argumentTokens', A> & Ctx & { decimalCallbacks: F }>,
> = number extends A['length']
  ? A
  : [S] extends [never]
    ? never
    : [S] extends [{ help: true } | { parserExited: true } | { repositoryDependent: true }]
      ? HelpExit<C, S, A>
      : CheckRules<S, Spec<C>['rules']> extends true
        ? A
        : never;
/** Explore unpinned axes while keeping every explicit decimal callback family fixed. */
type PinnedCallbackAlternatives<
  C extends GitCommandName,
  A extends readonly unknown[],
  F extends GitDecimalCallbacks,
  Ctx extends CommandGrammarContext,
  Source extends GitBooleanSource = Ctx extends { booleanSource: infer X extends GitBooleanSource }
    ? X
    : TupleUsesBoolean<C, A> extends true
      ? GitBooleanSource
      : 'modern',
  I extends 'bounded' | 'decimal-cast' = Ctx extends {
    integerProfile: infer P extends 'bounded' | 'decimal-cast';
  }
    ? P
    : TupleIntegerTraits<C, A> extends true
      ? 'bounded' | 'decimal-cast'
      : 'bounded',
  N extends boolean = TupleIntegerTraits<C, A> extends true ? boolean : false,
  B extends 32 | 64 = TupleIntegerTraits<C, A> extends true
    ? 32 | 64
    : [TupleCallbacks<C, A>] extends [never]
      ? 64
      : 32 | 64,
  Conflict extends 'immediate' | 'deferred' = Ctx extends {
    conflictStyle: infer X extends 'immediate' | 'deferred';
  }
    ? X
    : TupleUsesConflict<C, A> extends true
      ? 'immediate' | 'deferred'
      : 'immediate',
  EmptyRegistered extends boolean = Ctx extends { firstPassEmpty: infer X extends boolean }
    ? X
    : C extends 'cherry-pick'
      ? boolean
      : true,
  Overflow extends boolean = TupleUsesCompound<C, A> extends true ? boolean : false,
  OtherCallbacks extends GitDecimalCallbacks = CallbackChoices<
    Exclude<TupleCallbacks<C, A>, keyof F>
  >,
> = OtherCallbacks extends unknown
  ? Source extends unknown
    ? I extends unknown
      ? N extends unknown
        ? B extends unknown
          ? Conflict extends unknown
            ? EmptyRegistered extends unknown
              ? Overflow extends unknown
                ? BooleanTupleResult<
                    C,
                    A,
                    CommandState<
                      C,
                      A,
                      Put<Initial<C>, 'argumentTokens', A> &
                        Pick<
                          Ctx,
                          Extract<
                            keyof Ctx,
                            'filenameProfile' | 'filenameIgnoredValues' | 'emptyPickaxeRejected'
                          >
                        > & {
                          decimalCallbacks: F & OtherCallbacks;
                          booleanSource: Source;
                          integerProfile: I;
                          negativeMagnitudes: N;
                          decimalLongBits: B;
                          conflictStyle: Conflict;
                          firstPassEmpty: EmptyRegistered;
                          compoundNegatedOverflow: Overflow;
                        }
                    >
                  >
                : never
              : never
            : never
          : never
        : never
      : never
    : never
  : never;
/** Skip a duplicate retry only when all remaining scalar axes equal the checked defaults. */
type PinnedScalarAxesComplete<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = Ctx extends { integerProfile: 'bounded'; booleanSource: 'modern'; firstPassEmpty: true }
  ? [
      Extract<
        Spec<C>['rules'][number],
        {
          kind: 'scalar';
          parser: GitNumericParser | 'depth-initial' | 'object-filter' | 'object-filter-auto';
        }
      >,
    ] extends [never]
    ? [TupleCallbacks<C, A>] extends [never]
      ? TupleIntegerTraits<C, A> extends true
        ? false
        : TupleUsesCompound<C, A> extends true
          ? false
          : Ctx extends { conflictStyle: 'immediate' }
            ? true
            : TupleUsesConflict<C, A> extends true
              ? false
              : true
      : false
    : false
  : false;
/** A decimal pin does not silently pin unrelated parser implementations. */
type IndependentlyPinnedCallbacks<
  C extends GitCommandName,
  A extends readonly unknown[],
  F extends GitDecimalCallbacks,
  Ctx extends CommandGrammarContext,
> = [PinnedCallbackArguments<C, A, F, Ctx>] extends [never]
  ? PinnedScalarAxesComplete<C, A, Ctx> extends true
    ? never
    : PinnedCallbackAlternatives<C, A, F, Ctx>
  : A;

type BaseLocalParserProfiles<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext = {},
> = Spec<C> extends { guiScript: true }
  ? A extends readonly GitCommandArgument<C>[]
    ? CheckedGuiArguments<Spec<C>, A, Ctx>
    : never
  : A extends readonly LocalCommandArgument<C>[]
    ? Ctx extends { emptyPickaxeRejected: boolean }
      ? IndependentlyPinnedCallbacks<
          C,
          A,
          Ctx extends { decimalCallbacks: infer F extends GitDecimalCallbacks } ? F : {},
          Ctx
        >
      : Ctx extends { decimalCallbacks: infer F extends GitDecimalCallbacks }
        ? IndependentlyPinnedCallbacks<C, A, F, Ctx>
        : Ctx extends { integerProfile: 'bounded' | 'decimal-cast' }
          ? IndependentlyPinnedCallbacks<C, A, {}, Ctx>
          : Ctx extends { booleanSource: infer Source extends GitBooleanSource }
            ? Source extends 'modern'
              ? InitialLocalProfiles<C, A, Ctx>
              : TupleUsesBoolean<C, A> extends true
                ? BooleanTupleFamilies<C, A, Source, Ctx>
                : InitialLocalProfiles<C, A, Ctx>
            : InitialLocalProfiles<C, A, Ctx>
    : never;

/** A legacy string callback adds an alternative only if the whole tuple actually exits at help. */
type DeferredRepackHelp<A extends readonly unknown[]> =
  A extends readonly LocalCommandArgument<'repack'>[]
    ? CommandState<
        'repack',
        A,
        Put<Initial<'repack'>, 'argumentTokens', A> & { repackMaxPackSize: 'deferred' }
      > extends infer S
      ? [S] extends [never]
        ? never
        : [S] extends [{ parserExited: true }]
          ? A
          : never
      : never
    : never;
/** Check each complete legacy parser state, including the deferred update prerequisite. */
type LegacyReadTreeStateValid<S> = S extends { parserExited: true }
  ? true
  : CheckRules<S, Spec<'read-tree'>['rules']> extends true
    ? S extends { readTreeExcludeSeen: true }
      ? S extends { u: true }
        ? true
        : false
      : true
    : false;
type LegacyReadTreeArguments<
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = A extends readonly LocalCommandArgument<'read-tree'>[]
  ? CommandState<
      'read-tree',
      A,
      Put<Initial<'read-tree'>, 'argumentTokens', A> & Ctx & { readTreeExclude: 'legacy' }
    > extends infer S
    ? [S] extends [never]
      ? never
      : [LegacyReadTreeStateValid<S>] extends [true]
        ? A
        : never
    : never
  : never;
/** Keep the complete legacy walk, including failed option-union branches. */
type LsTreeBitState<A extends readonly unknown[], Ctx extends CommandGrammarContext> = [A] extends [
  readonly LocalCommandArgument<'ls-tree'>[],
]
  ? CommandState<
      'ls-tree',
      A,
      Put<Initial<'ls-tree'>, 'argumentTokens', A> & Ctx & { lsTreeModes: 'bits' }
    >
  : never;
/** Reached help bypasses final rules; every non-exiting legacy state still satisfies them. */
type LegacyLsTreeArguments<
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
  S = LsTreeBitState<A, Ctx>,
> = [S] extends [never] ? never : CheckRules<S, Spec<'ls-tree'>['rules']> extends true ? A : never;
/** Check each input tuple before collecting the family's failures. */
type LsTreeBitsBranch<
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = A extends unknown
  ? [A] extends [
      BaseLocalParserProfiles<'ls-tree', A, Omit<Ctx, 'lsTreeModes'> & { lsTreeModes: 'cmdmode' }>,
    ]
    ? [LsTreeBitState<A, Ctx>] extends [never]
      ? InvalidPass
      : A
    : [LegacyLsTreeArguments<A, Ctx>] extends [never]
      ? InvalidPass
      : A
  : never;
type CheckedLsTreeBits<
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
  R = LsTreeBitsBranch<A, Ctx>,
> = [R] extends [never] ? never : [Extract<R, InvalidPass>] extends [never] ? A : never;
type CheckedLocalParserProfiles<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext = {},
> = C extends 'ls-tree'
  ? Ctx extends { lsTreeModes: 'bits' }
    ? CheckedLsTreeBits<A, Ctx>
    : Ctx extends { lsTreeModes: 'cmdmode' }
      ? BaseLocalParserProfiles<C, A, Ctx>
      : [A] extends [BaseLocalParserProfiles<C, A, Ctx>]
        ? A
        : CheckedLsTreeBits<A, Ctx>
  : C extends 'read-tree'
    ? Ctx extends { readTreeExclude: 'legacy' }
      ? LegacyReadTreeArguments<A, Ctx>
      : Ctx extends { readTreeExclude: 'modern' }
        ? BaseLocalParserProfiles<C, A, Ctx>
        : [BaseLocalParserProfiles<C, A, Ctx>] extends [never]
          ? LegacyReadTreeArguments<A, Ctx>
          : A
    : C extends 'repack'
      ? Ctx extends { repackMaxPackSize: 'immediate' }
        ? BaseLocalParserProfiles<C, A, Ctx>
        : [BaseLocalParserProfiles<C, A, Ctx>] extends [never]
          ? DeferredRepackHelp<A>
          : A
      : BaseLocalParserProfiles<C, A, Ctx>;

/** Explore filename fields independently, checking the complete input in each state. */
type FilenameFields<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
  R extends readonly unknown[] = A,
  Ignored extends string = never,
  Assigned extends string = never,
> = R extends readonly [infer H, ...infer Rest]
  ? H extends readonly [infer K extends keyof Options<C>, infer V]
    ? Options<C>[K] extends { emptyIsUnset: true }
      ? Extract<V, `:(optional)${string}`> extends infer Paths extends string
        ? [Paths] extends [never]
          ? FilenameFields<C, A, Ctx, Rest, Ignored, Assigned>
          : [Exclude<Paths, Ignored | Assigned>] extends [never]
            ? FilenameFields<C, A, Ctx, Rest, Ignored, Assigned>
            :
                | FilenameFields<C, A, Ctx, Rest, Ignored | Paths, Assigned>
                | FilenameFields<C, A, Ctx, Rest, Ignored, Assigned | Paths>
        : never
      : FilenameFields<C, A, Ctx, Rest, Ignored, Assigned>
    : FilenameFields<C, A, Ctx, Rest, Ignored, Assigned>
  : CheckedLocalWithoutFilename<
      C,
      A,
      Ctx & {
        filenameProfile: 'optional';
        filenameIgnoredValues: Ignored;
        decimalCallbacks: Ctx extends { decimalCallbacks: infer F extends GitDecimalCallbacks }
          ? F
          : {};
      }
    >;
type HasFilenameUpdate<
  C extends GitCommandName,
  A extends readonly unknown[],
> = A extends readonly [infer H, ...infer R]
  ? H extends readonly [infer K extends keyof Options<C>, ...infer V]
    ? Options<C>[K] extends { emptyIsUnset: true }
      ? Options<C>[K] extends { ignore: true }
        ? true
        : V extends readonly [infer FilenameInput]
          ? [Extract<FilenameInput, '' | `:(optional)${string}`>] extends [never]
            ? HasFilenameUpdate<C, R>
            : true
          : HasFilenameUpdate<C, R>
      : HasFilenameUpdate<C, R>
    : HasFilenameUpdate<C, R>
  : false;
/** Project optional filename values without replaying unaffected whole tuples. */
type OptionalFilenameValues<
  C extends GitCommandName,
  A extends readonly unknown[],
  T = A[number],
> = T extends readonly [infer K extends keyof Options<C>, infer V]
  ? Options<C>[K] extends { emptyIsUnset: true }
    ? Extract<V, `:(optional)${string}`>
    : never
  : never;
/** Keep existing parser alternatives and add only observed filename profiles. */
type CheckedLocalArguments<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext = {},
> = Ctx extends { filenameProfile: 'optional' }
  ? Ctx extends { filenameIgnoredValues: string }
    ? CheckedLocalWithoutFilename<
        C,
        A,
        Ctx & {
          decimalCallbacks: Ctx extends { decimalCallbacks: infer F extends GitDecimalCallbacks }
            ? F
            : {};
        }
      >
    : [OptionalFilenameValues<C, A>] extends [never]
      ? CheckedLocalWithoutFilename<
          C,
          A,
          Ctx & {
            decimalCallbacks: Ctx extends { decimalCallbacks: infer F extends GitDecimalCallbacks }
              ? F
              : {};
          }
        >
      : FilenameFields<C, A, Ctx>
  : Ctx extends { filenameProfile: unknown }
    ? CheckedLocalWithoutFilename<
        C,
        A,
        Ctx & {
          decimalCallbacks: Ctx extends { decimalCallbacks: infer F extends GitDecimalCallbacks }
            ? F
            : {};
        }
      >
    : HasFilenameUpdate<C, A> extends true
      ? [CheckedLocalWithoutFilename<C, A, Ctx>] extends [never]
        ?
            | CheckedLocalWithoutFilename<
                C,
                A,
                Ctx & { filenameProfile: 'legacy'; decimalCallbacks: {} }
              >
            | CheckedLocalWithoutFilename<
                C,
                A,
                Ctx & { filenameProfile: 'intermediate'; decimalCallbacks: {} }
              >
            | FilenameFields<C, A, Ctx>
        : A
      : CheckedLocalWithoutFilename<C, A, Ctx>;

/** Replace only recognized aliases for type evaluation; emitted words are never rewritten. */
type SubmoduleInitTokens<A extends readonly unknown[]> = A extends readonly [infer H, ...infer Rest]
  ? H extends { operand: string } | readonly ['--'] | readonly ['-h'] | readonly ['--help']
    ? A
    : readonly [H extends readonly ['-i'] ? readonly ['--init'] : H, ...SubmoduleInitTokens<Rest>]
  : A;
type ReachedSubmoduleAlias<A extends readonly unknown[]> = A extends readonly [
  infer H,
  ...infer Rest,
]
  ? H extends { operand: string } | readonly ['--'] | readonly ['-h'] | readonly ['--help']
    ? false
    : H extends readonly ['-i']
      ? true
      : ReachedSubmoduleAlias<Rest>
  : false;
/** Preserve the complete command checker while selecting one helper alias capability. */
type CheckedLocalWithoutFilename<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext = {},
> = [C] extends ['submodule update' | 'submodule--helper update']
  ? Ctx extends { submoduleInitAlias: false }
    ? ['submodule--helper update'] extends [C]
      ? true extends ReachedSubmoduleAlias<A>
        ? never
        : CheckedLocalParserProfiles<C, A, Ctx>
      : CheckedLocalParserProfiles<C, A, Ctx>
    : Ctx extends { submoduleInitAlias: true }
      ? [CheckedLocalParserProfiles<C, SubmoduleInitTokens<A>, Ctx>] extends [never]
        ? never
        : A
      : [CheckedLocalParserProfiles<C, A, Ctx>] extends [never]
        ? [CheckedLocalParserProfiles<C, SubmoduleInitTokens<A>, Ctx>] extends [never]
          ? never
          : A
        : A
  : CheckedLocalParserProfiles<C, A, Ctx>;

/** Precompute the small command set instead of comparing every command's option union during inference. */
type BooleanCommandName = {
  [C in GitCommandName]: [
    Extract<Options<C>[keyof Options<C>], { parser: GitBooleanCallback }>,
  ] extends [never]
    ? never
    : C;
}[GitCommandName];
type TupleUsesConflict<
  C extends GitCommandName,
  A extends readonly unknown[],
> = TupleUsesConflictRaw<C, TraitArguments<C, A>>;
type TupleUsesConflictRaw<
  C extends GitCommandName,
  A extends readonly unknown[],
> = A extends readonly [infer T, ...infer Rest]
  ? T extends readonly [infer K extends keyof Options<C>, ...unknown[]]
    ? Options<C>[K] extends { nativeEnumCallback: 'conflict-style' }
      ? true
      : TupleUsesConflictRaw<C, Rest>
    : TupleUsesConflictRaw<C, Rest>
  : false;
/** Source uncertainty is evaluated per complete tuple; invalid input unions remain invalid. */
type BooleanTupleResult<C extends GitCommandName, A extends readonly unknown[], S> = [S] extends [
  never,
]
  ? never
  : [S] extends [{ help: true } | { parserExited: true } | { repositoryDependent: true }]
    ? HelpExit<C, S, A>
    : [S] extends [{ conflictStyle: 'deferred' }]
      ? DeferredConflictResult<C, A, S>
      : CheckRules<S, Spec<C>['rules']> extends true
        ? A
        : never;
type BooleanTupleAxes<
  C extends GitCommandName,
  A extends readonly unknown[],
  Source extends GitBooleanSource,
  I extends 'bounded' | 'decimal-cast',
  N extends boolean,
  B extends 32 | 64,
  F extends GitDecimalCallbacks,
  Conflict extends 'immediate' | 'deferred',
> = Source extends unknown
  ? I extends unknown
    ? N extends unknown
      ? B extends unknown
        ? F extends unknown
          ? Conflict extends unknown
            ? BooleanTupleResult<
                C,
                A,
                CommandState<
                  C,
                  A,
                  ProfileInitial<
                    C,
                    A,
                    {
                      integerProfile: I;
                      negativeMagnitudes: N;
                      decimalLongBits: B;
                      decimalCallbacks: F;
                      conflictStyle: Conflict;
                      booleanSource: Source;
                    }
                  >
                >
              >
            : never
          : never
        : never
      : never
    : never
  : never;
/** Delay numeric callback combinations until the argument list is a concrete nonempty tuple. */
type BooleanTupleFamilies<
  C extends GitCommandName,
  A extends readonly unknown[],
  Source extends GitBooleanSource,
  Ctx extends CommandGrammarContext,
> = A extends readonly [unknown, ...unknown[]]
  ? BooleanTupleAxes<
      C,
      A,
      Source,
      TupleIntegerTraits<C, A> extends true ? 'bounded' | 'decimal-cast' : 'bounded',
      TupleIntegerTraits<C, A> extends true ? false | true : false,
      TupleIntegerTraits<C, A> extends true
        ? 32 | 64
        : [TupleCallbacks<C, A>] extends [never]
          ? 64
          : 32 | 64,
      CallbackChoices<TupleCallbacks<C, A>>,
      Ctx extends { conflictStyle: infer P extends 'immediate' | 'deferred' }
        ? P
        : TupleUsesConflict<C, A> extends true
          ? 'immediate' | 'deferred'
          : 'immediate'
    >
  : A;
type TupleUsesBoolean<C extends GitCommandName, A extends readonly unknown[]> = TupleUsesBooleanRaw<
  C,
  TraitArguments<C, A>
>;
type TupleUsesBooleanRaw<
  C extends GitCommandName,
  A extends readonly unknown[],
> = A extends readonly [infer T, ...infer Rest]
  ? T extends readonly [infer K extends keyof Options<C>, ...unknown[]]
    ? Options<C>[K] extends { parser: GitBooleanCallback }
      ? true
      : TupleUsesBooleanRaw<C, Rest>
    : TupleUsesBooleanRaw<C, Rest>
  : false;
/** Invoke source alternatives only after the existing tuple checker has rejected the tuple. */
type BooleanArgumentsFallback<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = number extends A['length']
  ? A
  : TupleUsesBoolean<C, A> extends true
    ? Ctx extends { booleanSource: 'modern' }
      ? never
      : BooleanTupleFamilies<
          C,
          A,
          Ctx extends { booleanSource: infer P extends GitBooleanSource }
            ? P
            : 'legacy-units' | 'symmetric',
          Ctx
        >
    : never;
type CombinedArgumentsFallback<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = C extends BooleanCommandName
  ? [ConflictArgumentsFallback<C, A, Ctx>] extends [never]
    ? BooleanArgumentsFallback<C, A, Ctx>
    : A
  : ConflictArgumentsFallback<C, A, Ctx>;

/** Collect invalid finite dispatch alternatives before accepting the complete tuple. */
type InvalidDispatchAlternative<
  C extends GitCommandName,
  W extends string,
  Rest extends readonly unknown[],
  Prefix extends readonly unknown[] = readonly [],
  Ctx extends CommandGrammarContext = {},
> = W extends unknown
  ? string extends W
    ? never
    : W extends object
      ? never
      : {} extends Record<W, unknown>
        ? never
        : W extends keyof Dispatch<C>
          ? Dispatch<C>[W] extends infer Target extends GitCommandName
            ? [CheckedLocalArguments<Target, readonly [...Prefix, ...Rest], Ctx>] extends [never]
              ? true
              : never
            : true
          : [
                CheckedLocalArguments<
                  C,
                  readonly [...Prefix, { readonly operand: W }, ...Rest],
                  Ctx
                >,
              ] extends [never]
            ? true
            : never
  : never;

type CheckedDispatchedArguments<
  C extends GitCommandName,
  A extends readonly unknown[],
  Remaining extends readonly unknown[] = A,
  Prefix extends readonly unknown[] = readonly [],
  Ctx extends CommandGrammarContext = {},
> = Remaining extends readonly [{ readonly operand: infer W extends string }, ...infer Rest]
  ? [InvalidDispatchAlternative<C, W, Rest, Prefix, Ctx>] extends [never]
    ? // The list this branch checked, not A: Remaining is distributed over a union of argument
      // lists, and one list that names a subcommand must not accept the others.
      readonly [...Prefix, { readonly operand: W }, ...Rest]
    : never
  : Remaining extends readonly [infer H, ...infer Rest]
    ? H extends readonly [infer K, ...unknown[]]
      ? K extends DispatchOption<C>
        ? CheckedDispatchedArguments<C, A, Rest, readonly [...Prefix, H], Ctx>
        : CheckedLocalArguments<C, A, Ctx>
      : CheckedLocalArguments<C, A, Ctx>
    : CheckedLocalArguments<C, A, Ctx>;

/** Reinterpret only the actual child argv retained by native parent parsing. */
type MandatoryWordOperands<W extends readonly string[]> = {
  readonly [K in keyof W]: { readonly operand: W[K] };
};
type InvalidMandatoryPass = { invalidMandatoryPass: true };
type MandatoryParentState<
  C extends GitCommandName,
  A extends readonly unknown[],
  T extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = State<C, T, Put<Initial<C>, 'argumentTokens', A> & Ctx>;
type CheckedSubcommandPass<
  C extends GitCommandName,
  A extends readonly unknown[],
  P,
  Ctx extends CommandGrammarContext,
> = P extends {
  subcommand: infer W extends keyof Dispatch<C>;
  tokens: infer T extends readonly unknown[];
  remaining: infer R extends readonly string[];
}
  ? [MandatoryParentState<C, A, T, Ctx>] extends [never]
    ? InvalidMandatoryPass
    : Dispatch<C>[W] extends infer Target extends GitCommandName
      ? [CheckedLocalArguments<Target, MandatoryWordOperands<R>, Ctx>] extends [never]
        ? InvalidMandatoryPass
        : A
      : InvalidMandatoryPass
  : P extends { exited: true; tokens: infer T extends readonly unknown[] }
    ? [MandatoryParentState<C, A, T, Ctx>] extends [never]
      ? InvalidMandatoryPass
      : A
    : P extends { exited: 'dynamic' } | { delegated: true }
      ? A
      : InvalidMandatoryPass;
/** Every finite parser alternative must pass under the same selected source context. */
type CheckedMandatoryArguments<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = CheckedSubcommandPass<
  C,
  A,
  InitialParserPass<Spec<C>, A, Ctx extends { firstPassEmpty: false } ? false : true>,
  Ctx
> extends infer P
  ? [P] extends [never]
    ? never
    : [Extract<P, InvalidMandatoryPass>] extends [never]
      ? A
      : never
  : never;

/** The legacy empty parent pass can exit before any explicit stash child is parsed. */
type LegacyStashHelp<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = C extends 'stash' | `stash ${string}`
  ? Ctx extends { stashParent: 'modern' }
    ? false
    : InitialParserPass<
          Omit<Spec<C>, 'parserExit'> & {
            parserExit: {
              origin: 'git';
              reason: 'Legacy parent help precedes child dispatch';
              source: 'Git 2.25.1 builtin/stash.c:cmd_stash';
              flags: readonly ['-h', '--help'];
              firstPassOptions: readonly [];
              firstPassLongNames: readonly [];
              keepDashDash: true;
            };
          },
          A
        > extends infer P
      ? [P] extends [never]
        ? false
        : [P] extends [{ exited: true }]
          ? true
          : false
      : false
  : false;

/** Reject any known selected-command alternative whose reconstructed tuple is invalid. */
type InvalidSvnSelection<S, Ctx extends CommandGrammarContext> = S extends {
  kind: 'command';
  command: infer C extends DispatchTarget<'svn'>;
  remaining: infer W extends readonly string[];
}
  ? SvnTokens<W, Options<C>> extends infer A
    ? [A] extends [never]
      ? true
      : A extends readonly unknown[]
        ? [CheckedLocalArguments<C, A, Ctx>] extends [never]
          ? true
          : never
        : true
    : true
  : S extends { kind: 'none' }
    ? true
    : never;
/** Preserve existing tuple types when dispatch only removes a positional word. */
type CheckedSvnOperandScan<
  A extends readonly unknown[],
  R extends readonly unknown[] = A,
  Prefix extends readonly unknown[] = readonly [],
  Ctx extends CommandGrammarContext = {},
> = R extends readonly [{ readonly operand: infer W extends string }, ...infer Rest]
  ? string extends W
    ? CheckedSvnArguments<'svn', A, Ctx>
    : [W] extends [keyof Dispatch<'svn'>]
      ? [InvalidDispatchAlternative<'svn', W, Rest, Prefix, Ctx>] extends [never]
        ? A
        : never
      : [Extract<W, keyof Dispatch<'svn'> | 'help'>] extends [never]
        ? CheckedSvnOperandScan<A, Rest, readonly [...Prefix, { readonly operand: W }], Ctx>
        : CheckedSvnArguments<'svn', A, Ctx>
  : CheckedSvnArguments<'svn', A, Ctx>;

type CheckedSvnArguments<
  C extends 'svn',
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = SvnSelect<SvnWords<A>, Dispatch<'svn'>> extends infer Selected
  ? [Selected] extends [{ kind: 'none' }]
    ? CheckedLocalArguments<C, A, Ctx>
    : [InvalidSvnSelection<Selected, Ctx>] extends [never]
      ? A
      : never
  : never;

/** Keep correlated option-token union arms separate before checking each complete input. */
type SvnInputAlternatives<
  A extends readonly unknown[],
  Prefix extends readonly unknown[] = readonly [],
> = number extends A['length']
  ? readonly unknown[]
  : A extends readonly [infer H, ...infer R]
    ? H extends unknown
      ? SvnInputAlternatives<R, readonly [...Prefix, H]>
      : never
    : Prefix;
type InvalidSvnInput<A, Ctx extends CommandGrammarContext> = A extends readonly unknown[]
  ? [CheckedSvnOperandScan<A, A, readonly [], Ctx>] extends [never]
    ? true
    : never
  : true;
type CheckedSvnInputs<A extends readonly unknown[], Ctx extends CommandGrammarContext> = [
  InvalidSvnInput<SvnInputAlternatives<A>, Ctx>,
] extends [never]
  ? A
  : never;

/** True when a tuple of `Count` operands is at most `Max` long. */
type OperandIndexWithin<
  Count extends readonly unknown[],
  Max extends number,
  Seen extends readonly unknown[] = readonly [],
> = Seen['length'] extends Count['length']
  ? true
  : Seen['length'] extends Max
    ? false
    : OperandIndexWithin<Count, Max, readonly [...Seen, 0]>;
/** Whether the operand phase reads a "--" after `Count` operands as its own boundary. */
type OperandPhaseBoundary<
  C extends GitCommandName,
  Count extends readonly unknown[],
> = Spec<C> extends {
  parserExit: { remainingSeparator: infer Separator };
}
  ? Separator extends { maxIndex: infer Max extends number }
    ? OperandIndexWithin<Count, Max>
    : true
  : Spec<C> extends { parserExit: { remainingOperands: 'drop-leading-dashdash' } }
    ? Count extends readonly []
      ? true
      : false
    : false;
type LiteralDashDashMember<V> = true extends (V extends '--' ? true : false) ? true : false;
/**
 * The ordinary option pass consumes --end-of-options, and the operand phase then reads a "--"
 * as its boundary only where it looks for one (checkout: the first; reset: index 0 or 1; stash
 * push: the first word); anywhere else it is an operand word. A typed ["--"] that would be an
 * operand word, an operand "--" that would be the boundary, or an option after the marker is
 * refused, as at run time. Help before the marker exits first.
 */
type EndOfOptionsBoundaryRejected<
  C extends GitCommandName,
  A extends readonly unknown[],
  Marked extends boolean = false,
  Ended extends boolean = false,
  Count extends readonly unknown[] = readonly [],
> = A extends readonly [infer H, ...infer R]
  ? H extends { operand: infer V }
    ? Marked extends true
      ? Ended extends false
        ? LiteralDashDashMember<V> extends true
          ? OperandPhaseBoundary<C, Count> extends true
            ? true
            : EndOfOptionsBoundaryRejected<C, R, Marked, Ended, readonly [...Count, V]>
          : EndOfOptionsBoundaryRejected<C, R, Marked, Ended, readonly [...Count, V]>
        : EndOfOptionsBoundaryRejected<C, R, Marked, Ended, Count>
      : LiteralDashDashMember<V> extends true
        ? // The option pass stops at this "--" word, so a typed marker after it is a word too.
          true extends TypedMarkerIn<R>
          ? true
          : EndOfOptionsBoundaryRejected<C, R, Marked, Ended, readonly [...Count, V]>
        : EndOfOptionsBoundaryRejected<C, R, Marked, Ended, readonly [...Count, V]>
    : H extends readonly ['--']
      ? Marked extends true
        ? Ended extends false
          ? OperandPhaseBoundary<C, Count> extends true
            ? EndOfOptionsBoundaryRejected<C, R, Marked, true, Count>
            : true
          : true
        : TypedMarkerIn<R>
      : H extends readonly ['--end-of-options']
        ? Marked extends true
          ? true
          : EndOfOptionsBoundaryRejected<C, R, true, Ended, Count>
        : Marked extends true
          ? true
          : H extends readonly [ExitFlag<C, false>]
            ? false
            : H extends readonly [infer K extends keyof Options<C>]
              ? Options<C>[K] extends { lastArgDefault: true }
                ? R extends readonly [readonly ['--end-of-options'], ...unknown[]]
                  ? true
                  : EndOfOptionsBoundaryRejected<C, R, Marked, Ended, Count>
                : EndOfOptionsBoundaryRejected<C, R, Marked, Ended, Count>
              : EndOfOptionsBoundaryRejected<C, R, Marked, Ended, Count>
  : false;
/** A typed marker after a typed "--" is an operand word to Git, not the marker. */
type TypedMarkerIn<A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly ['--end-of-options']
    ? true
    : TypedMarkerIn<R>
  : false;
/**
 * The revision-walking commands (log, show, reflog, stash show/list, ...) keep --end-of-options
 * for setup_revisions, which reads every later word as a revision or path and still takes a raw
 * "--" word as the path separator. So, unless help exits first, an option after a typed marker
 * (even after ["--"]) and an operand "--" before the separator are refused, as at run time.
 */
type KeptEndOfOptionsRejected<
  C extends GitCommandName,
  A extends readonly unknown[],
  SeenOperand extends boolean = false,
> = A extends readonly [infer H, ...infer R]
  ? H extends readonly ['--']
    ? TupleAfterTypedMarker<R>
    : H extends readonly ['--end-of-options']
      ? AfterKeptEndOfOptions<
          R,
          false,
          // bundle create: a marker before the file leaves the revision parser one of its own
          SeenOperand extends true ? false : RevisionMarkerAfterOperand<C>
        >
      : H extends readonly [ExitFlag<C, false>, ...unknown[]]
        ? false
        : KeptEndOfOptionsRejected<C, R, H extends { operand: unknown } ? true : SeenOperand>
  : false;
type RevisionMarkerAfterOperand<C extends GitCommandName> =
  Spec<C> extends {
    options: { '--end-of-options': { afterOperand: true } };
  }
    ? true
    : false;
type AfterKeptEndOfOptions<
  A extends readonly unknown[],
  Ended extends boolean = false,
  Second extends boolean = false,
  SeenOperand extends boolean = false,
> = A extends readonly [infer H, ...infer R]
  ? H extends { operand: infer V }
    ? Ended extends false
      ? LiteralDashDashMember<V> extends true
        ? // bundle create reads its file before the revision parser, so a first -- is the file.
          [Second, SeenOperand] extends [true, false]
          ? AfterKeptEndOfOptions<R, Ended, Second, true>
          : true
        : AfterKeptEndOfOptions<R, Ended, Second, true>
      : AfterKeptEndOfOptions<R, Ended, Second, true>
    : H extends readonly ['--']
      ? AfterKeptEndOfOptions<R, true>
      : H extends readonly ['--end-of-options']
        ? [Second, SeenOperand, Ended] extends [true, true, false]
          ? AfterKeptEndOfOptions<R, Ended>
          : true
        : true
  : false;
/**
 * Where the operand phase reads a later "--" as an ordinary word (am, apply, config, describe,
 * ls-files, ls-remote, notes add, ...), or setup_revisions runs with assume_dashdash (cherry-pick,
 * revert), any tuple after a typed marker is refused, ["--"] included, unless help exits first.
 */
type WordEndOfOptionsRejected<
  C extends GitCommandName,
  A extends readonly unknown[],
> = A extends readonly [infer H, ...infer R]
  ? H extends readonly ['--']
    ? TupleAfterTypedMarker<R, true>
    : H extends readonly ['--end-of-options']
      ? TupleIn<R>
      : H extends readonly [ExitFlag<C, false>, ...unknown[]]
        ? false
        : WordEndOfOptionsRejected<C, R>
  : false;
/**
 * After a typed "--" the words are paths, a typed marker among them too, but the builder still
 * refuses an option tuple after any typed marker, as Git would read it as a word there (with
 * `AnyTuple`, a later ["--"] too: a second separator, or a revision word to cherry-pick).
 */
type TupleAfterTypedMarker<
  A extends readonly unknown[],
  AnyTuple extends boolean = false,
> = A extends readonly [infer H, ...infer R]
  ? H extends readonly ['--end-of-options']
    ? AnyTuple extends true
      ? TupleIn<R>
      : OptionTupleIn<R>
    : TupleAfterTypedMarker<R, AnyTuple>
  : false;
type OptionTupleIn<A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly ['--']
    ? OptionTupleIn<R>
    : H extends readonly unknown[]
      ? true
      : OptionTupleIn<R>
  : false;
type TupleIn<A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly unknown[]
    ? true
    : TupleIn<R>
  : false;
/** The marker check of a command with --end-of-options, by how its parser treats the marker. */
type OwnEndOfOptionsRejected<
  C extends GitCommandName,
  A extends readonly unknown[],
> = Spec<C> extends { options: { '--end-of-options': unknown } }
  ? Spec<C> extends { parserExit: { remainingOperands: string } }
    ? EndOfOptionsBoundaryRejected<C, A>
    : Spec<C> extends
          | { options: { '--end-of-options': { laterDashDash: 'operand' } } }
          | { parserExit: { splitRemainingPaths: false } }
      ? WordEndOfOptionsRejected<C, A>
      : KeptEndOfOptionsRejected<C, A>
  : false;
/**
 * A parent (stash, reflog) hands the words after a subcommand word to that child's grammar;
 * otherwise the command's own marker check applies.
 */
type EndOfOptionsRejected<
  C extends GitCommandName,
  A extends readonly unknown[],
> = Spec<C> extends { dispatch: infer D }
  ? A extends readonly [{ operand: infer W extends string }, ...infer R]
    ? W extends keyof D
      ? D[W] extends infer T extends GitCommandName
        ? OwnEndOfOptionsRejected<T, R>
        : false
      : OwnEndOfOptionsRejected<C, A>
    : OwnEndOfOptionsRejected<C, A>
  : OwnEndOfOptionsRejected<C, A>;
/**
 * A LASTARG_DEFAULT option (branch or tag --contains, --merged, ...) takes the next word as its
 * value whenever one follows, so a bare tuple is accepted only as the last token, or after help.
 * Checked for branch and tag; for-each-ref and refs list are deferred (see build.ts).
 */
type BareLastArgDefaultRejected<
  C extends GitCommandName,
  A extends readonly unknown[],
> = A extends readonly [infer H, ...infer R]
  ? H extends readonly [infer K extends string, ...infer V]
    ? K extends '--' | ExitFlag<C, false>
      ? false
      : K extends keyof Options<C>
        ? Options<C>[K] extends { lastArgDefault: true; value: `optional-${string}` }
          ? // [flag], [flag, undefined] and an optional or undefined-able value emit the bare flag.
            BareValue<V> extends false
            ? BareLastArgDefaultRejected<C, R>
            : R extends readonly []
              ? false
              : true
          : BareLastArgDefaultRejected<C, R>
        : BareLastArgDefaultRejected<C, R>
    : BareLastArgDefaultRejected<C, R>
  : false;
/** Whether a tuple's value part may be absent or undefined, so the builder emits the bare flag. */
type BareValue<V extends readonly unknown[]> = 0 extends V['length']
  ? true
  : V extends readonly [infer X]
    ? undefined extends X
      ? true
      : false
    : false;
type BranchBareLastArgDefault<C extends GitCommandName, A extends readonly unknown[]> = [
  C,
] extends ['branch']
  ? BareLastArgDefaultRejected<'branch', A>
  : [C] extends ['tag']
    ? BareLastArgDefaultRejected<'tag', A>
    : false;
/** The priority and audited mid-frequency commands whose types mirror the dash-operand refusal. */
type DashOperandCommand =
  | 'status'
  | 'diff'
  | 'log'
  | 'show'
  | 'add'
  | 'stage'
  | 'commit'
  | 'switch'
  | 'restore'
  | 'branch'
  | 'checkout'
  | 'clone'
  | 'fetch'
  | 'pull'
  | 'push'
  | 'merge'
  | 'rebase'
  | 'reset'
  | Exclude<`stash ${string}`, 'stash create'>
  | 'am'
  | 'apply'
  | 'cherry-pick'
  | 'revert'
  | 'clean'
  | 'config'
  | `config ${string}`
  | 'describe'
  | 'format-patch'
  | 'grep'
  | 'ls-files'
  | 'ls-remote'
  | 'mv'
  | 'notes'
  | `notes ${string}`
  | 'rm'
  | 'tag'
  | 'remote'
  | `remote ${string}`
  | 'worktree'
  | `worktree ${string}`;
type DashOperand<C extends GitCommandName, A extends readonly unknown[]> = [C] extends [
  DashOperandCommand,
]
  ? [DashOperandRefused<Spec<C>, A>] extends [true]
    ? true // A union of lists is refused only when every member is.
    : false
  : false;
/** git grep compiles its pattern expression and reads its revisions after option parsing. */
type GrepRefused<C extends GitCommandName, A extends readonly unknown[]> = [C] extends ['grep']
  ? GrepArgumentsRefused<Spec<'grep'>['options'], Spec<'grep'>['parserExit']['flags'][number], A>
  : false;
/** After a typed --end-of-options, the separator cmd_grep reads must be the typed ["--"]. */
type GrepMarkerRefused<C extends GitCommandName, A extends readonly unknown[]> = [C] extends [
  'grep',
]
  ? GrepMarkerSeparatorRefused<
      Spec<'grep'>['options'],
      Spec<'grep'>['parserExit']['flags'][number],
      A
    >
  : false;
/**
 * The longest argument list the types check; a longer one is left to the runtime check. The
 * parser walk builds one state per list element, and a long list exceeds the compiler's
 * instantiation depth limit ("Type instantiation is excessively deep"): about 80 elements for the
 * commands measured here, and
 * about 40 repeated options for the revision and diff option parsers. A longer list is accepted
 * and checked at runtime.
 */
type ArgumentLimit<C extends GitCommandName, A extends readonly unknown[]> = C extends 'stash'
  ? [Extract<A[number], { readonly operand: 'show' }>] extends [never]
    ? 64
    : 20 // stash show walks the diff option parser inside the dispatcher.
  : C extends
        | 'add'
        | 'branch'
        | 'clone'
        | 'commit'
        | 'fetch'
        | 'merge'
        | 'pull'
        | 'push'
        | 'reset'
        | 'restore'
        | 'status'
        | 'switch'
    ? 64
    : 32;
/** The lengths up to N, so the usual lists are measured without splitting a union. */
type UpTo<N extends number, T extends readonly unknown[] = [], U = never> = T['length'] extends N
  ? U | N
  : UpTo<N, [...T, unknown], U | T['length']>;
/** The lists of a union that are short enough to check; each list is measured on its own. */
type CheckableLists<C extends GitCommandName, A extends readonly unknown[]> = A extends unknown
  ? A['length'] extends UpTo<ArgumentLimit<C, A>>
    ? A
    : never
  : never;
type CheckedCommandGrammar<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext = {},
> = ArgumentsHaveLiteralNul<A> extends true
  ? never
  : number extends A['length']
    ? A
    : A['length'] extends UpTo<ArgumentLimit<C, A>>
      ? CheckedListsGrammar<C, A, Ctx>
      : CheckableLists<C, A> extends infer L extends readonly unknown[]
        ? [L] extends [never]
          ? A // A list longer than the type checker can walk is left to the runtime check.
          : [A] extends [L]
            ? // Every list is within its own limit, though not within the limit of the union.
              CheckedListsGrammar<C, A, Ctx>
            : [L] extends [CheckedCommandGrammar<C, L, Ctx>]
              ? A // The long lists of a union are left to the runtime check.
              : never
        : never;
type CheckedListsGrammar<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = [Extract<A[number], readonly ['--end-of-options']>] extends [never]
  ? true extends BranchBareLastArgDefault<C, A> | GrepRefused<C, A> | DashOperand<C, A>
    ? never
    : CheckedCommandGrammarBody<C, A, Ctx>
  : true extends
        | EndOfOptionsRejected<C, A>
        | BranchBareLastArgDefault<C, A>
        | GrepMarkerRefused<C, A>
        | DashOperand<C, A>
    ? never
    : CheckedCommandGrammarBody<C, A, Ctx>;
/** Select child grammar after precisely the native dispatcher's global options. */
type CheckedCommandGrammarBody<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext = {},
> = [C] extends ['svn']
  ? [A] extends [readonly [unknown, ...unknown[]]]
    ? NoInfer<CheckedSvnInputs<A, Ctx>>
    : CheckedLocalArguments<C, A, Ctx>
  : LegacyStashHelp<C, A, Ctx> extends true
    ? A
    : Spec<C> extends { parserExit: { mandatorySubcommand: true } }
      ? CheckedMandatoryArguments<C, A, Ctx>
      : Spec<C> extends { guiScript: true }
        ? CheckedLocalArguments<C, A, Ctx>
        : [Dispatch<C>] extends [never]
          ? CheckedLocalArguments<C, A, Ctx>
          : CheckedDispatchedArguments<C, A, A, readonly [], Ctx>;

/** Native help exits before later words; a union must guarantee the exit in every arm. */
type DocumentationExitToken =
  | readonly ['-h' | '--help' | '--help-all' | '--']
  | { readonly operand: '-h' | '--help' | '--help-all' | '--' };
type DocumentationIgnoredArgument<C extends GitCommandName> =
  | DocumentationArgument
  | LocalCommandArgument<C>
  | LocalCommandArgument<DispatchTarget<C>>
  | IgnoredAllowedArguments<C>
  | IgnoredAllowedArguments<DispatchTarget<C>>;
type LocalOptionFlag<C extends GitCommandName> = C extends GitCommandName
  ? keyof Options<C>
  : never;
/** Distribute flag unions but require every resulting shape to be valid. */
type CheckedIgnoredDocumentationToken<C extends GitCommandName, T> = T extends readonly [
  infer Flag extends string,
  ...infer Values,
]
  ? Flag extends DocumentationFlag | LocalOptionFlag<C> | LocalOptionFlag<DispatchTarget<C>>
    ? [readonly [Flag, ...Values]] extends [DocumentationIgnoredArgument<C>]
      ? true
      : false
    : [readonly [Flag, ...Values]] extends [RawIgnoredDocumentationArgument]
      ? true
      : false
  : [T] extends [{ readonly operand: string }]
    ? true
    : false;
type DocumentationTokenFits<
  C extends GitCommandName,
  T,
  Exited extends boolean,
> = Exited extends true
  ? CheckedIgnoredDocumentationToken<C, T>
  : [T] extends [DocumentationArgument]
    ? true
    : false;
type CheckedDocumentationTail<
  C extends GitCommandName,
  A extends readonly unknown[],
  Exited extends boolean = false,
> = A extends readonly [infer H, ...infer R]
  ? [DocumentationTokenFits<C, H, Exited>] extends [true]
    ? CheckedDocumentationTail<
        C,
        R,
        Exited extends true ? true : [H] extends [DocumentationExitToken] ? true : false
      >
    : false
  : DocumentationTokenFits<C, A[number], Exited>;
/** New ignored-word vocabulary must never escape into an ordinary command invocation. */
/** A guaranteed prefix selects documentation without first expanding local option vocabularies. */
export type DocumentationPrefix = readonly [readonly ['--help'], ...unknown[]];
/** Apply the same documentation tail and NUL checks used by the general command checker. */
export type CheckedDocumentationArguments<
  C extends DocumentationCommand,
  A extends DocumentationPrefix,
> = ArgumentsHaveLiteralNul<A> extends true
  ? never
  : [A] extends [readonly [unknown, ...infer Tail]]
    ? [CheckedDocumentationTail<C, Tail>] extends [true]
      ? A
      : never
    : never;

/** Reject every non-documentation input outside the original local argument vocabulary. */
type CheckedOriginalCommandGrammar<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext,
> = [A[number]] extends [LocalCommandArgument<C> | LocalCommandArgument<DispatchTarget<C>>]
  ? CobraSubcommandWordUsed<C, A[number]> extends true
    ? never
    : CheckedCommandGrammar<C, A, Ctx>
  : never;
/**
 * cobra (git-lfs) looks for a subcommand among the words of the command line before it parses
 * any flag or prints help, and it takes the word after a flag it does not know to be boolean,
 * such as -h or --help, as that flag's value even when the word is `--`. So a subcommand name
 * is refused as any operand, before or after `--`, and as any option value, for a git-lfs
 * command that has subcommands.
 */
type CobraSubcommandWordUsed<C extends GitCommandName, T> = C extends `lfs ${string}`
  ? true extends (
      T extends { operand: infer V extends string }
        ? CobraSubcommandName<C, V>
        : T extends readonly [unknown, ...infer Values]
          ? CobraSubcommandName<C, Extract<Values[number], string>>
          : false
    )
    ? true
    : false
  : false;
type CobraSubcommandName<C extends GitCommandName, V extends string> = V extends string
  ? V extends ''
    ? false
    : `${C} ${V}` extends GitCommandName
      ? true
      : false
  : false;

/** Select documentation before applying any local parser's option arities or constraints. */
export type CheckedCommandArguments<
  C extends GitCommandName,
  A extends readonly unknown[],
  Ctx extends CommandGrammarContext = {},
> = [C] extends [DocumentationCommand]
  ? [A] extends [readonly [readonly ['--help'], ...infer Tail]]
    ? ArgumentsHaveLiteralNul<A> extends true
      ? never
      : [CheckedDocumentationTail<C, Tail>] extends [true]
        ? A
        : never
    : CheckedOriginalCommandGrammar<C, A, Ctx>
  : CheckedOriginalCommandGrammar<C, A, Ctx>;

/** Ordinary dynamic argument arrays keep their original value vocabulary. */
/**
 * Commands whose parser exits at a reached usage or help word (usageExit, or a parserExit with
 * -h, --help or --help-all): parse_options never reads a later word, so the tail is not checked.
 */
export type UsageCommand = {
  [C in GitCommandName]: Spec<C> extends { usageExit: { flags: readonly string[] } }
    ? C
    : [HelpExitFlag<Spec<C>>] extends [never]
      ? never
      : C;
}[GitCommandName];
type HelpExitFlag<S> = S extends { parserExit: { flags: readonly (infer F extends string)[] } }
  ? F & ('-h' | '--help' | '--help-all')
  : never;
type UsageExitSpec<S> = S extends { usageExit: infer U }
  ? U
  : S extends { parserExit: infer P }
    ? P
    : never;
type UsageExitToken<C extends UsageCommand, First extends boolean> = UsageExitSpec<
  Spec<C>
> extends {
  flags: readonly (infer F extends string)[];
}
  ? First extends true
    ? UsageExitSpec<Spec<C>> extends { exceptFirst: readonly (infer Excluded)[] }
      ? readonly [Exclude<F, Excluded>]
      : readonly [F]
    : readonly [F]
  : never;
type IgnoredUsageTokenFits<C extends UsageCommand, T> = T extends readonly [
  infer F extends string,
  ...unknown[],
]
  ? F extends LocalOptionFlag<C>
    ? [T] extends [LocalCommandArgument<C> | IgnoredAllowedArguments<C>]
      ? true
      : false
    : [T] extends [RawIgnoredDocumentationArgument]
      ? true
      : false
  : [T] extends [{ readonly operand: string }]
    ? true
    : false;
type UsageTailFits<C extends UsageCommand, A extends readonly unknown[]> = A extends readonly [
  infer H,
  ...infer R,
]
  ? [IgnoredUsageTokenFits<C, H>] extends [true]
    ? UsageTailFits<C, R>
    : false
  : [A[number]] extends [never]
    ? true
    : [IgnoredUsageTokenFits<C, A[number]>] extends [true]
      ? true
      : false;
/** Check every possible reached flag separately, including numeric fallback paths. */
type UsagePrefixAlternatives<
  A extends readonly unknown[],
  Prefix extends readonly unknown[] = readonly [],
> = A extends readonly [infer H, ...infer R]
  ? H extends readonly [infer F, ...infer V]
    ? F extends unknown
      ? UsagePrefixAlternatives<R, readonly [...Prefix, readonly [F, ...V]]>
      : never
    : UsagePrefixAlternatives<R, readonly [...Prefix, H]>
  : Prefix;
type InvalidUsagePrefix<C extends UsageCommand, A> = A extends readonly unknown[]
  ? [CheckedCommandArguments<C, A>] extends [never]
    ? true
    : never
  : true;
type UsagePrefixFits<
  C extends UsageCommand,
  A extends readonly unknown[],
> = A extends readonly GitCommandArgument<C>[]
  ? [InvalidUsagePrefix<C, UsagePrefixAlternatives<A>>] extends [never]
    ? true
    : false
  : false;
type UsageArgumentsFit<
  C extends UsageCommand,
  A extends readonly unknown[],
  Prefix extends readonly unknown[] = readonly [],
> = A extends readonly [infer H, ...infer R]
  ? [H] extends [readonly ['--']]
    ? false
    : [H] extends [UsageExitToken<C, Prefix extends readonly [] ? true : false>]
      ? UsagePrefixFits<C, readonly [...Prefix, H]> extends true
        ? UsageTailFits<C, R>
        : false
      : UsageArgumentsFit<C, R, readonly [...Prefix, H]>
  : false;
/** Ignored words are admitted only after every possible prefix reaches native usage. */
export type CheckedUsageArguments<
  C extends UsageCommand,
  A extends readonly unknown[],
> = ArgumentsHaveLiteralNul<A> extends true
  ? never
  : UsageArgumentsFit<C, A> extends true
    ? A
    : never;

/** Where a grammar-checked command runs: in a repository, or with no repository selected. */
export type GitCommandTarget = Repo | GitContext;

/**
 * The parameter type that a refused argument list meets: it names the command and, when the
 * refusal comes from one of the command's final rules, that rule's reason. Only refused calls
 * compute it, so accepted calls are checked as before. The key is a symbol no value can carry.
 */
declare const refusedArguments: unique symbol;
export type RefusedCommandArguments<C extends GitCommandName, Reason extends string> = {
  readonly [refusedArguments]: `git ${C}: ${Reason}`;
};
export type Explained<C extends GitCommandName, A extends readonly unknown[], Checked> = [
  Checked,
] extends [never]
  ? 0 extends 1 & A
    ? never // An argument typed any stays refused.
    : RefusedCommandArguments<C, RefusalReason<C, A>>
  : Checked;
/**
 * Whether a word of the argument list is typed `any`. Such a list is refused (the grammar cannot
 * check the word); saying so before the grammar runs matters for an editor, which completes a word
 * by resolving the call with that word typed `any`, and the full check of such a list took about
 * half a second for every completion of an option word.
 */
type AnyWord<A extends readonly unknown[]> = true extends (
  A[number] extends infer E
    ? E extends readonly unknown[]
      ? 0 extends 1 & E[number]
        ? true
        : false
      : E extends { readonly operand: infer O }
        ? 0 extends 1 & O
          ? true
          : false
        : false
    : false
)
  ? true
  : false;
/**
 * Why the first argument outside the command's words is refused, for the error message of the
 * reporting overload only; never when every argument is one of the command's words.
 */
type VocabularyReason<C extends GitCommandName, A extends readonly unknown[]> = A extends readonly [
  infer E,
  ...infer Rest,
]
  ? E extends GitCommandArgument<C>
    ? VocabularyReason<C, Rest>
    : WordReason<GitCommandArgument<C>, E>
  : never;
type WordReason<G, E> = E extends readonly [infer W extends string, ...infer V]
  ? [Extract<G, readonly [W, ...unknown[]]>] extends [never]
    ? W extends ''
      ? 'unknown option "" (an empty word)'
      : `unknown option ${W}${AttachedHint<G, W>}`
    : V extends readonly []
      ? `${W} takes a value; give it in the same tuple, as in ["${W}", "<value>"]`
      : [TakesValue<G, W>] extends [never]
        ? `${W} takes no value`
        : `this value of ${W} is not accepted`
  : E extends { readonly operand: unknown }
    ? 'an operand is a string'
    : 'each argument is an option tuple, ["--"], or { operand: string }';
/** The tuples of option W that have a value slot (required or optional). */
type TakesValue<G, W extends string> = Exclude<
  Extract<G, readonly [W, ...unknown[]]>,
  readonly [W]
>;
/** Whether every letter of a short-option cluster is a flag of the command. */
type AllFlags<G, R extends string> = R extends `${infer L}${infer Rest}`
  ? [Extract<G, readonly [`-${L}`]>] extends [never]
    ? false
    : AllFlags<G, Rest>
  : true;
type AttachedHint<G, W extends string> = W extends `--${infer N}=${infer V}`
  ? N extends ''
    ? ''
    : [TakesValue<G, `--${N}`>] extends [never]
      ? ''
      : ` (give the value in its own element: ["--${N}", "${V}"])`
  : W extends `--${string}`
    ? ''
    : W extends `-${infer L}${infer R}`
      ? R extends ''
        ? ''
        : [TakesValue<G, `-${L}`>] extends [never]
          ? AllFlags<G, `${L}${R}`> extends true
            ? ' (write each short option in its own tuple)'
            : ''
          : ` (write it as ["-${L}", "${R}"])`
      : '';
type GenericRefusal =
  'a word out of place, an option without its value, a NUL, or a value Git cannot parse';
/** The first final rule a refused state breaks, for the error message only; see CheckRules. */
type FirstBrokenRule<S, R extends readonly Constraint[]> = R extends readonly [
  infer H extends Constraint,
  ...infer Rest extends readonly Constraint[],
]
  ? H extends { nativeWhatchangedOptIn: true } | { nativePackRedundantOptIn: true }
    ? FirstBrokenRule<S, Rest>
    : H extends { nativeEmptyPickaxe: true }
      ? S extends { emptyPickaxeRejected: true }
        ? false extends RuleStateValid<S, H>
          ? H
          : FirstBrokenRule<S, Rest>
        : FirstBrokenRule<S, Rest>
      : false extends RuleStateValid<S, H>
        ? H
        : FirstBrokenRule<S, Rest>
  : never;
/**
 * The first word that Git refuses as soon as it reads it, for the error message only: an option
 * that selects a second mode, a bare LASTARG_DEFAULT option of branch or tag followed by another
 * word, or a value that the option refuses after the words before it. The walk stops at `--`,
 * --end-of-options, a parser exit, an option that takes the rest, or a word that is refused for
 * another reason. never when no word is named.
 */
type WordRefusal<
  C extends GitCommandName,
  A extends readonly unknown[],
  Before extends readonly unknown[] = readonly [],
  Modes = {},
> = A extends readonly [infer H, ...infer R]
  ? H extends readonly ['--' | '--end-of-options' | ExitFlag<C, false>, ...unknown[]]
    ? never
    : H extends readonly [infer K extends keyof Options<C> & string, ...infer V]
      ? Options<C>[K] extends infer D extends OptionSpec
        ? ModeRefusal<K, D, Modes> extends infer M extends string
          ? [M] extends [never]
            ? BareLastArgRefusal<C, K, D, V, R> extends infer B extends string
              ? [B] extends [never]
                ? ValueRefusal<C, K, D, V, R, Before> extends infer X
                  ? [X] extends [never]
                    ? D extends { consumesRest: true }
                      ? never
                      : WordRefusal<C, R, readonly [...Before, H], SelectMode<K, D, V, Modes>>
                    : X extends string
                      ? X
                      : never // Refused here for a reason not named.
                  : never
                : B
              : never
            : M
          : never
        : never
      : WordRefusal<C, R, readonly [...Before, H], Modes>
  : never;
/** The option words that selected each mode group so far, keyed by group. */
type SelectMode<K extends string, D extends OptionSpec, V, Modes> = D extends {
  modeGroup: infer G extends string;
  modeValue: infer M;
}
  ? D extends { modeFromValue: true } | { set: false }
    ? Modes
    : V extends readonly [] | readonly [undefined]
      ? G extends keyof Modes
        ? Modes
        : Modes & { [P in G]: { word: K; mode: M } }
      : Modes
  : Modes;
type ModeRefusal<K extends string, D extends OptionSpec, Modes> = D extends {
  modeGroup: infer G extends string;
  modeValue: infer M;
}
  ? D extends { modeFromValue: true } | { set: false }
    ? never
    : G extends keyof Modes
      ? Modes[G] extends { word: infer P extends string; mode: infer Q }
        ? [Q] extends [M]
          ? never
          : `${K} and ${P} select different modes; give only one of them`
        : never
      : never
  : never;
type BareLastArgRefusal<
  C extends GitCommandName,
  K extends string,
  D extends OptionSpec,
  V extends readonly unknown[],
  R extends readonly unknown[],
> = C extends 'branch' | 'tag'
  ? D extends { lastArgDefault: true; value: `optional-${string}` }
    ? BareValue<V> extends true
      ? R extends readonly []
        ? never
        : `${K} takes the next word as its value; give the value in the same tuple, as in ["${K}", "HEAD"]`
      : never
    : never
  : never;
/**
 * Whether an option word is refused after the words before it: the reason of the option's first
 * broken check, or else, when the value alone is refused too, the value; a non-string marks a
 * word refused for a reason not named. never when the words before it already fail.
 */
type ValueRefusal<
  C extends GitCommandName,
  K extends string,
  D extends OptionSpec,
  V extends readonly unknown[],
  R extends readonly unknown[],
  Before extends readonly unknown[],
> = V extends readonly [] | readonly [undefined]
  ? never // A word without a value is checked with the next word that has one.
  : CommandState<C, Before> extends infer P
    ? [P] extends [never]
      ? never
      : [CommandState<C, readonly [...Before, readonly [K, ...V]]>] extends [never]
        ? CheckRefusal<
            D,
            Put<Put<P, '$value', TokenValue<readonly [K, ...V], D>>, '$remaining', R>
          > extends infer X extends string
          ? [X] extends [never]
            ? V extends readonly [infer L extends string | number]
              ? string extends L
                ? false
                : number extends L
                  ? false
                  : [CommandState<C, readonly [readonly [K, L]]>] extends [never]
                    ? `the value "${L}" of ${K} is not accepted${ValueHint<D>}`
                    : false
              : false
            : `${K}: ${X}`
          : false
        : never
    : never;
type CheckRefusal<D extends OptionSpec, S> = D extends {
  checks: infer Q extends readonly Constraint[];
}
  ? FirstBrokenRule<S, Q> extends infer H
    ? H extends { reason: infer X extends string }
      ? X
      : never
    : never
  : never;
type ValueHint<D extends OptionSpec> = D extends { allowed: infer L extends readonly unknown[] }
  ? ` (it takes one of: ${Joined<L>})`
  : D extends { parser: { kind: 'decimal'; bits: 32; signed: true; positive: true } }
    ? ' (it takes a whole number from 1 to 2147483647)'
    : D extends { parser: { kind: 'decimal'; bits: 32; signed: true } }
      ? ' (it takes a whole number from -2147483648 to 2147483647)'
      : '';
type Joined<L extends readonly unknown[]> = L extends readonly [
  infer H extends string | number | boolean,
  ...infer R,
]
  ? R extends readonly []
    ? `${H}`
    : `${H}, ${Joined<R>}`
  : '';
/**
 * Whether the command parses the words itself rather than handing them to a dispatched command:
 * the first word after the dispatcher's global options is not the name of a dispatched command.
 */
type LocallyParsed<C extends GitCommandName, A extends readonly unknown[]> = [Dispatch<C>] extends [
  never,
]
  ? true
  : A extends readonly [infer H, ...infer R]
    ? H extends { readonly operand: infer W extends string }
      ? W extends keyof Dispatch<C>
        ? false
        : true
      : H extends readonly [infer K, ...unknown[]]
        ? K extends DispatchOption<C>
          ? LocallyParsed<C, R>
          : true
        : false
    : true;
/**
 * What Git makes of the words after --end-of-options, for the error message only: an option tuple
 * there is an operand word to every parser, so it is named first; a `--` there is named only where
 * Git reads it as an operand word in any position (`laterDashDash: 'operand'`). Elsewhere a `--`
 * can still be the separator, and never is returned.
 */
type EndOfOptionsRefusal<
  C extends GitCommandName,
  A extends readonly unknown[],
> = AfterEndOfOptions<A> extends infer T extends readonly unknown[]
  ? FirstOptionTuple<T> extends infer K extends string
    ? [K] extends [never]
      ? Extract<T[number], readonly ['--']> extends never
        ? never
        : Options<C> extends { '--end-of-options': { laterDashDash: 'operand' } }
          ? "Git reads this -- after --end-of-options as an operand word, not as a separator; spell a literal word as { operand: '--' }"
          : never
      : `options cannot follow --end-of-options; Git reads ${K} as an operand word there`
    : never
  : never;
type AfterEndOfOptions<A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly ['--end-of-options']
    ? R
    : AfterEndOfOptions<R>
  : readonly [];
type FirstOptionTuple<A extends readonly unknown[]> = A extends readonly [infer H, ...infer R]
  ? H extends readonly ['--']
    ? FirstOptionTuple<R>
    : H extends readonly [infer K extends string, ...unknown[]]
      ? K
      : FirstOptionTuple<R>
  : never;
type RefusalReason<C extends GitCommandName, A extends readonly unknown[]> = [
  Extract<A[number], readonly ['--end-of-options']>,
] extends [never]
  ? LocalRefusalReason<C, A>
  : EndOfOptionsRejected<C, A> extends true
    ? EndOfOptionsRefusal<C, A> extends infer E extends string
      ? [E] extends [never]
        ? LocalRefusalReason<C, A>
        : E
      : GenericRefusal
    : LocalRefusalReason<C, A>;
type LocalRefusalReason<C extends GitCommandName, A extends readonly unknown[]> = LocallyParsed<
  C,
  A
> extends true
  ? WordRefusal<C, A> extends infer W extends string
    ? [W] extends [never]
      ? RuleRefusal<C, A>
      : W
    : GenericRefusal
  : GenericRefusal;
type RuleRefusal<C extends GitCommandName, A extends readonly unknown[]> = CommandState<
  C,
  A
> extends infer S
  ? [S] extends [never]
    ? GenericRefusal
    : FirstBrokenRule<S, Spec<C>['rules']> extends infer H
      ? [H] extends [never]
        ? GenericRefusal
        : H extends { reason: infer R extends string }
          ? R
          : GenericRefusal
      : GenericRefusal
  : GenericRefusal;
/**
 * Signature of `command()` from `type-git/strict`.
 *
 * Each overload checks the arguments through the `Checked` type parameter, whose default is
 * filled in only after `C` and `A` are inferred. Written inline in the parameter type, the check
 * was also evaluated against every command name while TypeScript inferred the call, which cost
 * about 1.2 million type instantiations for the first call in a file. Keep `NoInfer` around it,
 * so that `Checked` is never inferred from the arguments. `Checked` is not meant to be written:
 * a type argument given for it replaces the check, as a cast would.
 *
 * The overloads for every command come first. A call is accepted when any overload accepts it,
 * whatever their order, but an editor completes an unfinished argument list from the first
 * overload, and only these overloads describe the argument words of the named command. The text
 * overload is repeated last because TypeScript 7 reports only the last overload whose arity fits
 * a refused call, and only this one names the rule that the arguments break.
 *
 * When `C` is every command name, the check is skipped (`Checked` is `unknown`). An editor
 * completing the command name resolves the call with the name left out, so `C` is the whole
 * union there, and checking the arguments against each command took several seconds for every
 * completion. A name typed as the whole `GitCommandName` gets only the word check of `A` at compile
 * time; the runtime check still applies the command's rules.
 */
export interface GitCommandFunction {
  <
    C extends GitCommandName,
    const A extends readonly GitCommandArgument<NoInfer<C>>[],
    Checked = unknown extends C
      ? never // A command name typed any stays refused.
      : GitCommandName extends C
        ? unknown
        : 0 extends 1 & A
          ? never // An argument list typed any stays refused.
          : AnyWord<A> extends true
            ? RefusedCommandArguments<C, GenericRefusal>
            : Explained<C, A, CheckedCommandArguments<C, A>>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts: GitCommandExecOpts<'bytes'> & { stdout: 'bytes' },
  ): Promise<RawResult<Uint8Array>>;
  <
    C extends GitCommandName,
    const A extends readonly GitCommandArgument<NoInfer<C>>[],
    Checked = unknown extends C
      ? never // A command name typed any stays refused.
      : GitCommandName extends C
        ? unknown
        : 0 extends 1 & A
          ? never // An argument list typed any stays refused.
          : AnyWord<A> extends true
            ? RefusedCommandArguments<C, GenericRefusal>
            : Explained<C, A, CheckedCommandArguments<C, A>>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts?: GitCommandExecOpts,
  ): Promise<RawResult>;
  <
    C extends GitCommandName,
    const A extends readonly GitCommandArgument<NoInfer<C>>[],
    Checked = unknown extends C
      ? never // A command name typed any stays refused.
      : GitCommandName extends C
        ? unknown
        : 0 extends 1 & A
          ? never // An argument list typed any stays refused.
          : AnyWord<A> extends true
            ? RefusedCommandArguments<C, GenericRefusal>
            : Explained<C, A, CheckedCommandArguments<C, A>>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts: GitCommandExecOpts<GitOutputMode> | undefined,
  ): Promise<RawResult<string | Uint8Array>>;
  <
    C extends UsageCommand,
    const A extends readonly unknown[],
    Checked = CheckedUsageArguments<C, A>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts: GitCommandExecOpts<'bytes'> & { stdout: 'bytes' },
  ): Promise<RawResult<Uint8Array>>;
  <
    C extends UsageCommand,
    const A extends readonly unknown[],
    Checked = CheckedUsageArguments<C, A>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts?: GitCommandExecOpts,
  ): Promise<RawResult>;
  <
    C extends UsageCommand,
    const A extends readonly unknown[],
    Checked = CheckedUsageArguments<C, A>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts: GitCommandExecOpts<GitOutputMode> | undefined,
  ): Promise<RawResult<string | Uint8Array>>;
  <
    C extends DocumentationCommand,
    const A extends DocumentationPrefix,
    Checked = CheckedDocumentationArguments<C, A>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts: GitCommandExecOpts<'bytes'> & { stdout: 'bytes' },
  ): Promise<RawResult<Uint8Array>>;
  <
    C extends DocumentationCommand,
    const A extends DocumentationPrefix,
    Checked = CheckedDocumentationArguments<C, A>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts?: GitCommandExecOpts,
  ): Promise<RawResult>;
  <
    C extends DocumentationCommand,
    const A extends DocumentationPrefix,
    Checked = CheckedDocumentationArguments<C, A>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts: GitCommandExecOpts<GitOutputMode> | undefined,
  ): Promise<RawResult<string | Uint8Array>>;
  <
    C extends GitCommandName,
    const A extends readonly GitCommandArgument<NoInfer<C>>[],
    Checked = unknown extends C
      ? never // A command name typed any stays refused.
      : GitCommandName extends C
        ? unknown
        : 0 extends 1 & A
          ? never // An argument list typed any stays refused.
          : AnyWord<A> extends true
            ? RefusedCommandArguments<C, GenericRefusal>
            : Explained<C, A, CheckedCommandArguments<C, A>>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts?: GitCommandExecOpts,
  ): Promise<RawResult>;
  // Reporting only: reached when every overload above refused the call, as the last overload it
  // gives the error TypeScript 7 prints. Its words are not limited to the command's, so the error
  // names the first word that is not one of them, or else the rule the arguments break. It accepts
  // nothing the text overload above refuses.
  <
    C extends GitCommandName,
    const A extends readonly unknown[],
    Checked = unknown extends C
      ? never
      : GitCommandName extends C
        ? RefusedCommandArguments<C, GenericRefusal>
        : 0 extends 1 & A
          ? never
          : AnyWord<A> extends true
            ? RefusedCommandArguments<C, GenericRefusal>
            : [VocabularyReason<C, A>] extends [never]
              ? Explained<C, A, CheckedCommandArguments<C, A>>
              : RefusedCommandArguments<C, VocabularyReason<C, A>>,
  >(
    target: GitCommandTarget,
    command: C,
    args: A & NoInfer<Checked>,
    opts?: GitCommandExecOpts,
  ): Promise<RawResult>;
}
