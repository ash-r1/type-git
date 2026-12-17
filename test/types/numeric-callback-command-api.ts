import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'describe', [['--abbrev', '+010'], ['--long']]);
command(git, 'describe', [['--abbrev', '2147483648'], ['--long']]);
command(git, 'describe', [['--abbrev'], ['--long']]);
command(git, 'cherry-pick', [['--mainline', '-4294967295'], { operand: 'HEAD' }]);
command(git, 'grep', [['-9223372036854775808'], { operand: 'needle' }]);
command(git, 'diff-files', [['-U', '']]);
command(git, 'diff-files', [['--unified', '4294967295'], ['-U']]);
command(git, 'rev-list', [['--max-count', '+001'], ['--all']]);
// C long 32 saturation gives a nonzero abbreviation; C long 64 narrows to zero.
command(git, 'describe', [['--abbrev', '4294967296'], ['--long']]);
// Negative overflow narrows to zero on C long 64, but to a nonzero minimum on C long 32.
command(git, 'describe', [['--abbrev', '-9223372036854775809'], ['--long']]);
// C long 32 saturation remains positive; C long 64 narrowing is negative.
command(git, 'cherry-pick', [['--mainline', '2147483648'], ['-h']]);
// Older revision-count atoi accepts a decimal prefix.
command(git, 'rev-list', [['--max-count', '1k'], ['--all']]);
// @ts-expect-error Tab width rejects negatives in addition to checked 32-bit bounds.
command(git, 'log', [['--expand-tabs', '-1']]);
// Older unified context accepts negative signed int values.
command(git, 'diff-files', [['-U', '-4294967295']]);
// Older revision counts narrow atoi results rather than rejecting overflow.
command(git, 'rev-list', [['--max-count', 2147483648], ['--all']]);
// @ts-expect-error Explicit booleans cannot supply a numeric callback argument.
command(git, 'describe', [['--abbrev', true]]);

declare const dynamicCount: number;
declare const dynamicBigCount: bigint;
command(git, 'grep', [[`-${dynamicCount}`], { operand: 'needle' }]);
command(git, 'grep', [[`-${dynamicBigCount}`], { operand: 'needle' }]);

command(git, 'apply', [['-p', '+001'], ['-h']]);
// Older strip count uses atoi before help and accepts negative results.
command(git, 'apply', [['-p', '-1'], ['-h']]);

// @ts-expect-error Mainline zero is invalid for both C long widths.
command(git, 'cherry-pick', [['--mainline', '0'], ['-h']]);
// @ts-expect-error Every C long width rejects an all-zero abbreviation with --long.
command(git, 'describe', [['--abbrev', '0'], ['--long']]);
