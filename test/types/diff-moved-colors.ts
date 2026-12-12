import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
command(git, 'diff', [['--color-moved']]);
command(git, 'diff', [['--color-moved', '']]);
command(git, 'diff', [['--color-moved', 'YES']]);
command(git, 'diff', [['--color-moved', '1k']]);
command(git, 'diff', [['--color-moved', 'plain']]);
command(git, 'diff', [['--color-moved', 'dimmed_zebra']]);
command(git, 'diff', [['--color-moved', dynamic]]);
command(git, 'diff', [['--no-color-moved']]);
command(git, 'diff', [['--no-color-moved-ws']]);
// @ts-expect-error Mode names are case-sensitive after Git boolean parsing.
command(git, 'diff', [['--color-moved', 'PLAIN'], ['-h']]);
// @ts-expect-error Reached callbacks reject unknown mode names.
command(git, 'diff', [['--color-moved', 'unknown']]);
// @ts-expect-error Values outside the signed 32-bit boolean range are invalid in all sources.
command(git, 'diff', [['--color-moved', '2147483648']]);
// @ts-expect-error Full diff help continues to later invalid modes.
command(git, 'diff', [['-h'], ['--color-moved', 'PLAIN']]);
// @ts-expect-error An explicit boolean is not an optional string value.
command(git, 'diff', [['--color-moved', true]]);
command(git, 'diff', [['--color-moved-ws', 'no']]);
command(git, 'diff', [['--color-moved-ws', ' ignore-space-change ']]);
command(git, 'diff', [['--color-moved-ws', 'ignore-space-at-eol,ignore-all-space']]);
command(git, 'diff', [['--color-moved-ws', 'allow-indentation-change']]);
command(git, 'diff', [['--color-moved-ws', 'unknown,no']]);
command(git, 'diff', [['--color-moved-ws', 'é,no']]);
command(git, 'diff', [['--color-moved-ws', 'no,,no']]);
command(git, 'diff', [['--color-moved-ws', 'ignore-all-space,no,allow-indentation-change']]);
command(git, 'diff', [['--color-moved-ws', dynamic]]);
// @ts-expect-error An empty whitespace token is invalid unless a later no resets it.
command(git, 'diff', [['--color-moved-ws', '']]);
// @ts-expect-error Reset spelling is case-sensitive.
command(git, 'diff', [['--color-moved-ws', 'NO']]);
// @ts-expect-error Unknown tokens after the last reset remain invalid.
command(git, 'diff', [['--color-moved-ws', 'no,unknown']]);
// @ts-expect-error A trailing empty token after a reset is invalid.
command(git, 'diff', [['--color-moved-ws', 'no,']]);
// @ts-expect-error Indentation cannot be combined with other whitespace modes at the end.
command(git, 'diff', [['--color-moved-ws', 'ignore-all-space,allow-indentation-change']]);
// @ts-expect-error The final conflict applies in either token order.
command(git, 'diff', [['--color-moved-ws', 'allow-indentation-change,ignore-space-change']]);
// @ts-expect-error C trimming does not discard non-ASCII whitespace.
command(git, 'diff', [['--color-moved-ws', ' no']]);
// @ts-expect-error Later occurrences cannot clear an earlier callback failure.
command(git, 'diff', [['--color-moved-ws', 'unknown'], ['--color-moved-ws', 'no']]);
// @ts-expect-error A later negation cannot clear an earlier callback failure.
command(git, 'diff', [['--color-moved-ws', 'unknown'], ['--no-color-moved-ws']]);
// @ts-expect-error Blame runs an earlier whitespace callback before help.
command(git, 'blame', [['--color-moved-ws', 'unknown'], ['-h']]);
command(git, 'blame', [['-h'], ['--color-moved-ws', 'unknown']]);
command(git, 'log', [['--color-moved-ws', 'unknown'], ['-h']]);
command(git, 'difftool', [['--color-moved-ws', 'unknown'], ['--tool-help']]);
// @ts-expect-error Clearing tool-help restores the retained callback.
command(git, 'difftool', [['--color-moved-ws', 'unknown'], ['--tool-help'], ['--no-tool-help']]);
declare const possibleMode: 'plain' | 'PLAIN';
// @ts-expect-error Every supplied mode alternative must be valid.
command(git, 'diff', [['--color-moved', possibleMode]]);
declare const possibleWhitespace: 'no' | 'unknown';
// @ts-expect-error Every supplied whitespace alternative must be valid.
command(git, 'diff', [['--color-moved-ws', possibleWhitespace]]);
// @ts-expect-error An explicit boolean is not a required string value.
command(git, 'diff', [['--color-moved-ws', false]]);
// @ts-expect-error NUL remains invalid even before a reset and after help.
command(git, 'blame', [['-h'], ['--color-moved-ws', 'unknown\0,no']]);

// Ignored moved-color enum values retain each frontend's help phase.
command(git, 'log', [['--color-moved', 'PLAIN'], ['-h']]);
command(git, 'blame', [['-h'], ['--color-moved', 'PLAIN']]);
command(git, 'difftool', [['--color-moved', 'PLAIN'], ['--tool-help']]);
