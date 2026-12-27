import type { PushRefspecParser } from './push-refspecs.js';

/** Characters check_refname_format always refuses; ':' and '*' depend on the refspec shape. */
type RefnameCharacter = ' ' | '~' | '^' | '?' | '[' | '\\' | '\t' | '\n' | '\x7f';
/** Certain refusals of check_refname_format for the text after `refs/<x>/`; others stay runtime. */
type RefnameTailInvalid<V extends string> = V extends
  | ''
  | `.${string}`
  | `/${string}`
  | `${string}/`
  | `${string}.`
  | `${string}//${string}`
  | `${string}/.${string}`
  | `${string}..${string}`
  | `${string}@{${string}`
  | `${string}.lock`
  | `${string}.lock/${string}`
  | `${string}${RefnameCharacter}${string}`
  ? true
  : false;
/**
 * A literal tag name whose expanded refspec parse_refspec refuses. A name with ':' splits the
 * refspec differently per command and stays runtime, as do wide strings.
 */
type TagNameInvalid<W> = W extends string
  ? string extends W
    ? false
    : W extends `${string}:${string}`
      ? false
      : RefnameTailInvalid<W>
  : false;
/** A word that set_refspecs cannot accept under --delete; wide strings stay unknown. */
type DeleteWordInvalid<W> = W extends string
  ? string extends W
    ? false
    : W extends '' | '@' | `${string}:${string}` | `${string}*${string}`
      ? true
      : RefnameTailInvalid<W>
  : false;
/** The text before and after the last ':' of a refspec, or never without one. */
type LastColon<S extends string, Pre extends string = ''> = S extends `${infer A}:${infer B}`
  ? B extends `${string}:${string}`
    ? LastColon<B, `${Pre}${A}:`>
    : readonly [`${Pre}${A}`, B]
  : never;
/** A side of a refspec check_refname_format certainly refuses (one level allowed, no glob). */
type RefspecNameInvalid<N extends string> = N extends '@' | `${string}:${string}`
  ? true
  : RefnameTailInvalid<N>;
/** parse_refspec for a literal without '*': fetch allows an empty side, push needs a destination. */
type RefspecSidesInvalid<Src extends string, Dst, Fetch extends boolean> = Fetch extends true
  ? Src extends ''
    ? Dst extends string
      ? Dst extends ''
        ? false
        : RefspecNameInvalid<Dst>
      : false
    : true extends
          | RefspecNameInvalid<Src extends '@' ? 'HEAD' : Src>
          | (Dst extends string ? (Dst extends '' ? false : RefspecNameInvalid<Dst>) : false)
      ? true
      : false
  : Dst extends string
    ? Dst extends ''
      ? true
      : RefspecNameInvalid<Dst>
    : RefspecNameInvalid<Src extends '@' ? 'HEAD' : Src>;
type RefspecBodyInvalid<L extends string, Fetch extends boolean> = [Fetch, L] extends [false, ':']
  ? false
  : [LastColon<L>] extends [never]
    ? RefspecSidesInvalid<L, undefined, Fetch>
    : LastColon<L> extends readonly [infer Src extends string, infer Dst extends string]
      ? RefspecSidesInvalid<Src, Dst, Fetch>
      : false;
/**
 * A literal refspec word parse_refspec certainly refuses. A pattern (with '*') and a negative
 * refspec other than an empty one or one with ':' stay runtime, as do wide strings.
 */
type RefspecWordInvalid<W, Fetch extends boolean> = W extends string
  ? {} extends Record<W, unknown> // A template can hide the ':' that splits its sides.
    ? false
    : W extends `${string}*${string}`
      ? false
      : W extends `^${infer L}`
        ? L extends '' | `${string}:${string}`
          ? true
          : false
        : RefspecBodyInvalid<W extends `+${infer L}` ? L : W, Fetch>
  : false;
/**
 * Walk refspec words: `tag` consumes the next word. A word that may be `tag` (a wide string or
 * a union that includes it) and unknown lengths stay accepted for the runtime check.
 */
type Words<
  W extends readonly unknown[],
  D extends boolean,
  Fetch extends boolean = false,
> = W extends readonly [infer H, ...infer R]
  ? [H] extends ['tag']
    ? R extends readonly [infer T, ...infer Rest]
      ? TagNameInvalid<T> extends true
        ? false
        : Words<Rest, D, Fetch>
      : R extends readonly []
        ? false
        : true
    : 'tag' extends H
      ? true
      : D extends true
        ? DeleteWordInvalid<H> extends true
          ? false
          : Words<R, D, Fetch>
        : true extends RefspecWordInvalid<H, Fetch>
          ? false
          : Words<R, D, Fetch>
  : true;
type Skip<W extends readonly unknown[], N extends number> = N extends 1
  ? W extends readonly [unknown, ...infer R]
    ? R
    : W extends readonly []
      ? W
      : readonly unknown[]
  : W;
type AsWords<V> = V extends string ? readonly [V] : V extends readonly unknown[] ? V : never;
type HasNewline<V> = V extends string
  ? string extends V
    ? false
    : V extends `${string}\n${string}`
      ? true
      : false
  : V extends readonly (infer E)[]
    ? true extends HasNewline<E>
      ? true
      : false
    : false;

type RemoteNameCharacter = ' ' | '~' | '^' | ':' | '?' | '[' | '\\' | '*' | '\t' | '\n' | '\x7f';
/** Certain refusals of valid_remote_name for a literal name; other control bytes stay runtime. */
type RemoteNameInvalid<V> = V extends string
  ? string extends V
    ? false
    : V extends
          | ''
          | `.${string}`
          | `/${string}`
          | `${string}/`
          | `${string}//${string}`
          | `${string}/.${string}`
          | `${string}..${string}`
          | `${string}@{${string}`
          | `${string}.lock`
          | `${string}.lock/${string}`
          | `${string}${RemoteNameCharacter}${string}`
      ? true
      : false
  : false;

/** A rename to a different literal name that valid_remote_name certainly refuses. */
type RemoteRenameInvalid<V> = V extends readonly [infer A extends string, infer B extends string]
  ? string extends A
    ? false
    : [A] extends [B]
      ? false
      : [B] extends [A]
        ? false
        : RemoteNameInvalid<B>
  : false;
/** A literal set-head pair whose refs/remotes/<remote>/<branch> certainly fails the format. */
type RemoteHeadInvalid<V> = V extends readonly [infer A extends string, infer B extends string]
  ? string extends A
    ? false
    : string extends B
      ? false
      : `${A}/${B}` extends `${string}.`
        ? true
        : RemoteNameInvalid<`${A}/${B}`>
  : false;
/** A literal remote whose refs/remotes/<remote>/HEAD refname_is_safe refuses. */
type RemoteHeadDeleteInvalid<V> = V extends string
  ? string extends V
    ? false
    : V extends
          | ''
          | '.'
          | '..'
          | `/${string}`
          | `${string}/`
          | `${string}//${string}`
          | `./${string}`
          | `../${string}`
          | `${string}/.`
          | `${string}/..`
          | `${string}/./${string}`
          | `${string}/../${string}`
      ? true
      : false
  : false;

/** A literal tracked branch whose refs/heads/<branch> refspec side certainly fails. */
type RemoteTrackInvalid<V> = V extends ''
  ? true
  : V extends `${string}*${string}*${string}`
    ? true
    : V extends `${infer A}*${infer B}`
      ? // One '*' is a glob; the rest of the name must still be a valid refname.
        RemoteTrackInvalid<`${A}x${B}`>
      : V extends `${string}.`
        ? true
        : RemoteNameInvalid<V>;
/** Characters that are not a plain one-character atom in a POSIX ERE. */
type RegexSpecial = '\\' | '^' | '$' | '|' | '(' | ')' | '[' | ']' | '{' | '}' | '*' | '+' | '?';
/**
 * A body made only of optional one-character pieces (`x*`, `a?`, `.*`): 'dot' when one piece is
 * `.*`, 'opt' otherwise, false for anything else (left to the runtime check).
 */
type OptionalPieces<B, Dot extends boolean = false> = B extends ''
  ? Dot extends true
    ? 'dot'
    : 'opt'
  : B extends `${infer C}${infer Q}${infer R}`
    ? C extends RegexSpecial
      ? false
      : Q extends '*' | '?'
        ? OptionalPieces<
            R,
            Dot extends true ? true : C extends '.' ? (Q extends '*' ? true : false) : false
          >
        : false
    : false;
/** Strip one leading `^`; the anchor count decides which optional bodies match every URL. */
type UrlPatternBody<V extends string> = V extends `^${infer B}`
  ? B extends `${infer I}$`
    ? OptionalPieces<I> extends 'dot'
      ? true
      : false
    : OptionalPieces<B> extends false
      ? false
      : true
  : V extends `${infer B}$`
    ? OptionalPieces<B> extends false
      ? false
      : true
    : OptionalPieces<V> extends false
      ? false
      : true;
/** Literal patterns that certainly match every URL; other shapes stay runtime. */
type UniversalUrlPattern<V> = V extends string
  ? string extends V
    ? false
    : V extends '(.*)'
      ? true
      : UrlPatternBody<V>
  : false;
/** Whether a literal value passes the selected push parser. */
export type PushRefspecLiteral<V, P extends PushRefspecParser> = P extends 'remote-name'
  ? RemoteNameInvalid<V> extends true
    ? false
    : true
  : P extends 'remote-rename-operands'
    ? RemoteRenameInvalid<V> extends true
      ? false
      : true
    : P extends 'remote-head-operands'
      ? RemoteHeadInvalid<V> extends true
        ? false
        : true
      : P extends 'remote-head-delete'
        ? RemoteHeadDeleteInvalid<V> extends true
          ? false
          : true
        : P extends 'remote-track-branch'
          ? RemoteTrackInvalid<V> extends true
            ? false
            : true
          : P extends 'remote-url-delete-pattern'
            ? UniversalUrlPattern<V> extends true
              ? false
              : true
            : P extends 'push-option-text'
              ? HasNewline<V> extends true
                ? false
                : true
              : [AsWords<V>] extends [never]
                ? true
                : Words<
                      Skip<
                        AsWords<V>,
                        P extends
                          | 'refspec-operands'
                          | 'push-delete-operands'
                          | 'fetch-refspec-operands'
                          ? 1
                          : 0
                      >,
                      P extends 'push-delete-operands' | 'push-delete-refspecs' ? true : false,
                      P extends 'fetch-refspec-operands' | 'fetch-refspec-words' ? true : false
                    > extends true
                  ? true
                  : false;
