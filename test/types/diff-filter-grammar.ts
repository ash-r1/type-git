import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
command(git, 'diff', [['--diff-filter', ''], ['-h']]);
command(git, 'diff', [['--diff-filter', 'ACDMRTUXBacdmrtuxb*'], ['-h']]);
command(git, 'diff', [['--diff-filter', 'bad'], ['-h']]);
command(git, 'diff', [['--diff-filter', 'AAaa**'], ['-h']]);
command(git, 'diff', [['--diff-filter', dynamic]]);
// @ts-expect-error Unknown change classes are rejected when reached.
command(git, 'diff', [['--diff-filter', 'Z'], ['-h']]);
// @ts-expect-error Full diff help continues through later callbacks.
command(git, 'diff', [['-h'], ['--diff-filter', 'Z']]);
// @ts-expect-error Unknown lowercase change classes do not become valid through folding.
command(git, 'diff', [['--diff-filter', 's']]);
// @ts-expect-error Decimal digits are not change classes.
command(git, 'diff', [['--diff-filter', '0']]);
// @ts-expect-error Leading spaces are not separators.
command(git, 'diff', [['--diff-filter', ' A']]);
// @ts-expect-error Trailing newlines are not ignored.
command(git, 'diff', [['--diff-filter', 'A\n']]);
// @ts-expect-error Non-ASCII text is not a change class.
command(git, 'diff', [['--diff-filter', 'é']]);
// @ts-expect-error A reached callback error survives a later valid occurrence.
command(git, 'diff', [['--diff-filter', 'Z'], ['--diff-filter', 'A']]);
// @ts-expect-error Blame reaches the callback before its internal help.
command(git, 'blame', [['--diff-filter', 'Z'], ['-h']]);
command(git, 'blame', [['-h'], ['--diff-filter', 'Z']]);
// @ts-expect-error Shortlog reaches the callback before its internal help.
command(git, 'shortlog', [['--diff-filter', 'Z'], ['-h']]);
command(git, 'shortlog', [['-h'], ['--diff-filter', 'Z']]);
command(git, 'log', [['--diff-filter', 'Z'], ['-h']]);
command(git, 'difftool', [['--diff-filter', 'Z'], ['--tool-help']]);
// @ts-expect-error Clearing tool-help restores the delegated diff callback.
command(git, 'difftool', [['--diff-filter', 'Z'], ['--tool-help'], ['--no-tool-help']]);
declare const possibleClass: 'A' | 'Z';
// @ts-expect-error Every supplied literal alternative must be valid.
command(git, 'diff', [['--diff-filter', possibleClass]]);
// @ts-expect-error Required string values cannot be booleans.
command(git, 'diff', [['--diff-filter', true]]);
// @ts-expect-error A known forbidden ASCII suffix remains invalid after a long valid prefix.
command(git, 'diff', [['--diff-filter', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAZ']]);
