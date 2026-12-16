import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { StringCallbackLiteral } from '../../src/constraints/string-callback-types.js';
declare const git: GitContext;
declare const dynamic: string;
declare const symbolic: `${string}:`;
declare const invalidUnion: 'verbatim' | 'bogus';

command(git, 'fast-export', [['--anonymize-map', 'one:two:'], ['-h']]);
command(git, 'fast-export', [['--anonymize-map', symbolic], ['-h']]);
command(git, 'fast-export', [['--anonymize-map', dynamic], ['-h']]);
command(git, 'fast-export', [['-h'], ['--anonymize-map', ':']]);
command(git, 'fast-import', [['--signed-tags', 'sign-if-invalid=']]);
command(git, 'fast-import', [['--signed-commits', 'sign-if-invalid=key\n']]);
command(git, 'fast-import', [['--signed-tags', dynamic]]);
// @ts-expect-error First separator leaves an empty key.
command(git, 'fast-export', [['--anonymize-map', ':value'], ['-h']]);
// @ts-expect-error First separator leaves an empty replacement.
command(git, 'fast-export', [['--anonymize-map', 'key:'], ['-h']]);
// @ts-expect-error An empty identity mapping is invalid.
command(git, 'fast-export', [['--anonymize-map', ''], ['-h']]);
// @ts-expect-error Native names and prefixes are case sensitive.
command(git, 'fast-import', [['--signed-tags', 'SIGN-IF-INVALID=']]);
// @ts-expect-error Signature modes cannot have trailing whitespace.
command(git, 'fast-import', [['--signed-commits', 'verbatim ']]);
// @ts-expect-error Known invalid union members must not be discarded.
command(git, 'fast-import', [['--signed-tags', invalidUnion]]);
// @ts-expect-error Only sign-if-invalid permits the equals suffix.
command(git, 'fast-import', [['--signed-commits', 'strip=key']]);

type Check<T extends true> = T;
export type StringTemplateCases = readonly [
  Check<StringCallbackLiteral<`${string}:`, 'anonymize-map'>>,
  Check<StringCallbackLiteral<`:${string}`, 'anonymize-map'> extends false ? true : false>,
  Check<StringCallbackLiteral<`${number}:tail`, 'anonymize-map'>>,
  Check<StringCallbackLiteral<`sign-if-invalid=${string}`, 'fast-import-sign'>>,
  Check<StringCallbackLiteral<'x:' | 'x:y:', 'anonymize-map'> extends false ? true : false>,
];

declare const opaqueCallback: string & { readonly callbackValue: unique symbol };
declare const opaqueWithInvalid: typeof opaqueCallback | 'bogus';
command(git, 'fast-import', [['--signed-tags', opaqueCallback]]);
command(git, 'fast-export', [['--anonymize-map', opaqueCallback], ['-h']]);
// @ts-expect-error An opaque arm cannot erase a known invalid mode.
command(git, 'fast-import', [['--signed-tags', opaqueWithInvalid]]);
export type OpaqueCallbackCases = readonly [
  Check<StringCallbackLiteral<typeof opaqueCallback, 'fast-import-sign'>>,
  Check<StringCallbackLiteral<typeof opaqueCallback, 'anonymize-map'>>,
  Check<StringCallbackLiteral<typeof opaqueWithInvalid, 'fast-import-sign'> extends false ? true : false>,
];
