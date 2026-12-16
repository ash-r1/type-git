import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
declare const opaque: string & { readonly opaqueFilter: unique symbol };
declare const numeric: `blob:limit=${number}`;
declare const prefixedNumeric: `tree:1${number}`;
declare const invalidOrOpaque: 'BAD' | typeof opaque;
command(git, 'fetch', [['--filter', opaque]]);
command(git, 'fetch', [['--filter', numeric]]);
command(git, 'fetch', [['--filter', prefixedNumeric]]);
// @ts-expect-error runtime deferral must not erase the known-invalid input arm
command(git, 'fetch', [['--filter', invalidOrOpaque]]);
command(git, 'clone', [['--filter', 'auto'], { operand: 'source' }]);
command(git, 'fetch', [['--filter', 'blob:limit= 0x10K'], ['--filter', 'tree:+077m']]);
command(git, 'fetch', [['--filter', 'combine:+blob:none++tree:1'], ['--filter', dynamic]]);
command(git, 'fetch', [['--filter', 'sparse:oid=']]);
command(git, 'fetch', [['--filter', 'combine:sparse:oid=%00']]);
command(git, 'fetch', [['--filter', 'blob:none'], ['--no-filter'], ['--filter', 'auto']]);
command(git, 'fetch', [['--filter', 'combine:blob:none'], ['--filter', 'tree:1'], ['--no-filter'], ['--filter', 'auto']]);
command(git, 'fetch', [['--filter', 'blob:none'], ['--no-filter'], ['--filter', 'tree:1'], ['--no-filter'], ['--filter', 'auto']]);
// @ts-expect-error invalid filter spelling
command(git, 'fetch', [['--filter', 'blob:None']]);
// @ts-expect-error invalid octal number
command(git, 'fetch', [['--filter', 'tree:08']]);
// Older strtoumax sign policies accept this; defer selection to runtime.
command(git, 'fetch', [['--filter', 'blob:limit=-1']]);
// @ts-expect-error dropped filter syntax
command(git, 'fetch', [['--filter', 'sparse:path=file']]);
// @ts-expect-error object type enum
command(git, 'fetch', [['--filter', 'object:type=delta']]);
// @ts-expect-error combine requires a suffix
command(git, 'fetch', [['--filter', 'combine:']]);
// @ts-expect-error auto is not a subfilter
command(git, 'fetch', [['--filter', 'combine:blob:none+auto']]);
// @ts-expect-error raw reserved character must be escaped
command(git, 'fetch', [['--filter', 'combine:sparse:oid=a b']]);
// @ts-expect-error repeated auto is rejected
command(git, 'fetch', [['--filter', 'auto'], ['--filter', 'auto']]);
// @ts-expect-error auto cannot follow an active filter
command(git, 'fetch', [['--filter', 'blob:none'], ['--filter', 'auto']]);
// @ts-expect-error auto cannot precede another filter
command(git, 'clone', [['--filter', 'auto'], ['--filter', 'tree:1'], { operand: 'source' }]);
// @ts-expect-error implicit combination permanently clears allow_auto_filter
command(git, 'fetch', [['--filter', 'blob:none'], ['--filter', 'tree:1'], ['--no-filter'], ['--filter', 'auto']]);
// @ts-expect-error cat-file does not allow auto, including before help
command(git, 'cat-file', [['--filter', 'auto'], ['-h']]);
// @ts-expect-error revision filter values are checked too
command(git, 'rev-list', [['--objects'], ['--filter', 'tree:bad'], { operand: 'HEAD' }]);

// Unknown filter choices retain runtime validation rather than assuming a simple filter.
command(git, 'fetch', [['--filter', dynamic], ['--filter', 'tree:1'], ['--no-filter'], ['--filter', 'auto']]);

// Long leading-zero numbers are valid Git input; bounded proof defers the suffix to runtime.
command(git, 'fetch', [['--filter', 'blob:limit=0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001']]);

// Native accepts long leading whitespace; bounded trim must defer rather than fail compilation.
command(git, 'fetch', [['--filter', 'blob:limit=                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                1']]);

// Numeric widths and percent-decoding share the pinned runtime profile.
command(git, 'fetch', [['--filter', 'blob:limit=18446744073709551615']]);
command(git, 'fetch', [['--filter', 'tree:0xffffffffffffffff']]);
command(git, 'fetch', [['--filter', 'combine:tree:%2b1']]);
command(git, 'fetch', [['--filter', 'combine:combine:blob:none%2Btree:1']]);
// @ts-expect-error Unsigned long overflows before help or a later reset.
command(git, 'cat-file', [['--filter', 'tree:18446744073709551616'], ['-h']]);
// @ts-expect-error Unit multiplication also checks the 64-bit bound.
command(git, 'fetch', [['--filter', 'blob:limit=17179869184g'], ['--no-filter']]);
// @ts-expect-error Decoding happens before the nested grammar and numeric bound checks.
command(git, 'fetch', [['--filter', 'combine:tree:1844674407370955161%36']]);
// @ts-expect-error The decoded plus starts another child, which cannot be auto.
command(git, 'fetch', [['--filter', 'combine:combine:tree:1%2Bauto']]);
// @ts-expect-error Git reserves unescaped bytes through ASCII space, including SOH.
command(git, 'fetch', [['--filter', 'combine:sparse:oid=\u0001']]);
declare const numericTemplate: `tree:${number}`;
command(git, 'fetch', [['--filter', numericTemplate]]);
declare const encodedTemplate: `combine:tree:%${string}`;
command(git, 'fetch', [['--filter', encodedTemplate]]);
