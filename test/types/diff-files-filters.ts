import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'diff-files', []);
command(git, 'diff-files', [['--max-count', '-2147483648']]);
command(git, 'diff-files', [['--max-count', '-2']]);
command(git, 'diff-files', [['--max-count', '3']]);
command(git, 'diff-files', [['--max-count', '4'], ['--max-count', '3']]);
// Manual stage selection runs after revision parsing, regardless of argv order.
command(git, 'diff-files', [['--base'], ['--max-count', '4']]);
command(git, 'diff-files', [['--max-count', '4'], ['--ours']]);
command(git, 'diff-files', [['--theirs'], ['-4']]);
command(git, 'diff-files', [['--max-age', '1'], ['--max-age', '-1']]);
command(git, 'diff-files', [['--min-age', '18446744073709551615']]);
command(git, 'diff-files', [['--since', 'yesterday'], ['--max-age', '-1']]);
command(git, 'diff-files', [['--max-age', '1'], ['--after', 'yesterday']]);
// Unpinned legacy atoi can wrap these; selected Git owns its lexical profile.
command(git, 'diff-files', [['--max-count', '4294967295']]);
command(git, 'diff-files', [['--min-age', '18446744073709551616']]);
// @ts-expect-error Final count above3 is rejected in every profile.
command(git, 'diff-files', [['--max-count', '4']]);
// @ts-expect-error Numeric shorthand shares the final count bound.
command(git, 'diff-files', [['-4']]);
// @ts-expect-error The later count determines final state.
command(git, 'diff-files', [['--max-count', '3'], ['--max-count', '4']]);
// @ts-expect-error Final numeric age1 is not the default sentinel.
command(git, 'diff-files', [['--min-age', '1']]);
// @ts-expect-error A manual stage changes count but does not clear timestamp filters.
command(git, 'diff-files', [['--base'], ['--max-age', '1']]);
declare const count: '3' | '4';
// @ts-expect-error Every known alternative must meet the bound.
command(git, 'diff-files', [['--max-count', count]]);
command(git, 'diff-files', [['--max-count', '4'], ['-h']]);
