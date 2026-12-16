import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
command(git, 'diff', [['--dirstat']]);
command(git, 'diff', [['-X']]);
command(git, 'diff', [['--dirstat-by-file']]);
command(git, 'diff', [['--cumulative']]);
command(git, 'diff', [['--dirstat', '']]);
command(git, 'diff', [['--dirstat', 'files']]);
command(git, 'diff', [['-X', '1.']]);
command(git, 'diff', [['--dirstat', '000.000']]);
command(git, 'diff', [['--dirstat', '1000']]);
command(git, 'diff', [['--dirstat', '99999999999999999999999999999999999']]);
command(git, 'diff', [['--dirstat-by-file', 'files,10.25,cumulative']]);
command(git, 'diff', [['--dirstat', dynamic]]);
// @ts-expect-error A leading empty parameter is invalid.
command(git, 'diff', [['--dirstat', ',files']]);
// @ts-expect-error A trailing empty parameter is invalid.
command(git, 'diff', [['--dirstat', 'files,']]);
// @ts-expect-error Interior empty parameters are invalid.
command(git, 'diff', [['--dirstat', 'files,,lines']]);
// @ts-expect-error Named parameters are case-sensitive.
command(git, 'diff', [['--dirstat', 'FILES']]);
// @ts-expect-error Parameters are not trimmed.
command(git, 'diff', [['--dirstat', ' files']]);
// @ts-expect-error Trailing parameter whitespace is invalid.
command(git, 'diff', [['--dirstat', 'files ']]);
// @ts-expect-error Percentages must begin with an ASCII digit.
command(git, 'diff', [['--dirstat', '+1']]);
// @ts-expect-error Negative percentages do not enter the numeric parser.
command(git, 'diff', [['--dirstat', '-1']]);
// @ts-expect-error A decimal fraction still requires an integer digit.
command(git, 'diff', [['--dirstat-by-file', '.5']]);
// @ts-expect-error Multiple decimal points are invalid.
command(git, 'diff', [['--dirstat', '1..']]);
// @ts-expect-error Scientific notation is invalid on the short alias too.
command(git, 'diff', [['-X', '1e2']]);
// @ts-expect-error A percent sign is not part of the lexical percentage.
command(git, 'diff', [['--dirstat', '1%']]);
// @ts-expect-error Unit suffixes are invalid.
command(git, 'diff', [['--dirstat', '1k']]);
// @ts-expect-error A final newline is not part of a valid percentage.
command(git, 'diff', [['--dirstat', '1\n']]);
// @ts-expect-error Later named parameters cannot repair an unknown token.
command(git, 'diff', [['--dirstat', 'unknown,files']]);
// @ts-expect-error Diff full help continues to later invalid callbacks.
command(git, 'diff', [['-h'], ['--dirstat', 'BAD']]);
// @ts-expect-error Blame reaches earlier invalid callbacks before help.
command(git, 'blame', [['-X', 'BAD'], ['-h']]);
command(git, 'blame', [['-h'], ['-X', 'BAD']]);
command(git, 'log', [['--dirstat', 'BAD'], ['-h']]);
command(git, 'difftool', [['--dirstat', 'BAD'], ['--tool-help']]);
// @ts-expect-error Clearing tool-help restores the retained callback.
command(git, 'difftool', [['--dirstat', 'BAD'], ['--tool-help'], ['--no-tool-help']]);
declare const alternative: 'files' | 'BAD';
// @ts-expect-error Every supplied literal alternative must be valid.
command(git, 'diff', [['--dirstat', alternative]]);
// @ts-expect-error A later valid callback does not clear an earlier failure.
command(git, 'diff', [['--dirstat', 'BAD'], ['--dirstat', 'files']]);
// @ts-expect-error Optional strings do not accept explicit booleans.
command(git, 'diff', [['--dirstat', true]]);
// @ts-expect-error No-argument cumulative does not accept values.
command(git, 'diff', [['--cumulative', 'files']]);
// @ts-expect-error NUL is invalid even after help.
command(git, 'blame', [['-h'], ['--dirstat', 'files\0']]);
