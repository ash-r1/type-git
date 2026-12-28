import type { ConfigKeyLiteral } from './config-key-types.js';
import type { ConfigParameterParser } from './config-parameters.js';
import type { GitBooleanLiteral } from './git-boolean-types.js';
import type { PushRefspecLiteral } from './push-refspec-types.js';

/** The key and value of a literal parameter, split at its first '='; no '=' means no value. */
type Split<P extends string> = P extends `${infer K}=${infer T}`
  ? readonly [K, T]
  : readonly [P, undefined];
/**
 * Mirror of validCloneConfigParameters for one literal parameter: a valid key
 * (canonicalConfigKey), a value for clone.defaultRemoteName, and a Git boolean (or no value) for
 * clone.rejectShallow and clone.filterSubmodules. A key with a subsection is another key.
 */
type ParameterInvalid<P> = P extends string
  ? {} extends Record<P, unknown>
    ? // A template still names its key when the text before its first '=' is literal.
      P extends `${infer K}=${string}`
      ? {} extends Record<K, unknown>
        ? false
        : K extends ''
          ? true
          : ConfigKeyLiteral<K> extends false
            ? true
            : false
      : false
    : Split<P> extends readonly [infer K extends string, infer T]
      ? K extends ''
        ? true
        : ConfigKeyLiteral<K> extends false
          ? true
          : Lowercase<K> extends 'clone.defaultremotename'
            ? T extends undefined
              ? true
              : false
            : Lowercase<K> extends 'clone.rejectshallow' | 'clone.filtersubmodules'
              ? T extends string
                ? GitBooleanLiteral<T> extends true
                  ? false
                  : true
                : false
              : false
      : false
  : false;
type ListInvalid<V> = V extends string
  ? ParameterInvalid<V>
  : V extends readonly (infer E)[]
    ? true extends ParameterInvalid<E>
      ? true
      : false
    : false;
/** A last value that is not known in the types (a wide string or an array of unknown length). */
type Unknown = { readonly unknownRemoteName: true };
/** The value of the last clone.defaultRemoteName parameter of a tuple, or undefined. */
type LastRemoteName<V> = V extends string
  ? LastRemoteName<readonly [V]>
  : V extends readonly [...infer Init, infer Last]
    ? Last extends string
      ? {} extends Record<Last, unknown>
        ? Unknown
        : Split<Last> extends readonly [infer K extends string, infer T extends string]
          ? Lowercase<K> extends 'clone.defaultremotename'
            ? ConfigKeyLiteral<K> extends true
              ? T
              : LastRemoteName<Init>
            : LastRemoteName<Init>
          : LastRemoteName<Init>
      : Unknown
    : V extends readonly []
      ? undefined
      : Unknown;
/** Without --origin the last clone.defaultRemoteName must be a valid remote name. */
type RemoteNameInvalid<V> =
  LastRemoteName<V> extends infer N
    ? [N] extends [undefined | Unknown]
      ? false
      : N extends string
        ? PushRefspecLiteral<N, 'remote-name'> extends true
          ? false
          : true
        : false
    : false;

/** Whether a literal value passes the selected config parameter parser. */
export type ConfigParameterLiteral<
  V,
  P extends ConfigParameterParser,
> = P extends 'clone-config-parameters'
  ? ListInvalid<V> extends true
    ? false
    : true
  : RemoteNameInvalid<V> extends true
    ? false
    : true;
