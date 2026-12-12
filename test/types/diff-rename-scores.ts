import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
command(git, 'diff', [['--break-rewrites', ''], ['-h']]);
command(git, 'diff', [['--break-rewrites', '.'], ['-h']]);
command(git, 'diff', [['--break-rewrites', '%'], ['-h']]);
command(git, 'diff', [['--break-rewrites', '.%'], ['-h']]);
command(git, 'diff', [['--break-rewrites', '0.5'], ['-h']]);
command(git, 'diff', [['--break-rewrites', '50%'], ['-h']]);
command(git, 'diff', [['--break-rewrites', '123456789012345678901234567890'], ['-h']]);
command(git, 'diff', [['--break-rewrites']]);
command(git, 'diff', [['--break-rewrites', dynamic]]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['--break-rewrites', 'bad'], ['-h']]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['-h'], ['--break-rewrites', 'bad']]);
command(git, 'diff', [['-B', ''], ['-h']]);
command(git, 'diff', [['-B', '.'], ['-h']]);
command(git, 'diff', [['-B', '%'], ['-h']]);
command(git, 'diff', [['-B', '.%'], ['-h']]);
command(git, 'diff', [['-B', '0.5'], ['-h']]);
command(git, 'diff', [['-B', '50%'], ['-h']]);
command(git, 'diff', [['-B', '123456789012345678901234567890'], ['-h']]);
command(git, 'diff', [['-B']]);
command(git, 'diff', [['-B', dynamic]]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['-B', 'bad'], ['-h']]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['-h'], ['-B', 'bad']]);
command(git, 'diff', [['--find-renames', ''], ['-h']]);
command(git, 'diff', [['--find-renames', '.'], ['-h']]);
command(git, 'diff', [['--find-renames', '%'], ['-h']]);
command(git, 'diff', [['--find-renames', '.%'], ['-h']]);
command(git, 'diff', [['--find-renames', '0.5'], ['-h']]);
command(git, 'diff', [['--find-renames', '50%'], ['-h']]);
command(git, 'diff', [['--find-renames', '123456789012345678901234567890'], ['-h']]);
command(git, 'diff', [['--find-renames']]);
command(git, 'diff', [['--find-renames', dynamic]]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['--find-renames', 'bad'], ['-h']]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['-h'], ['--find-renames', 'bad']]);
command(git, 'diff', [['-M', ''], ['-h']]);
command(git, 'diff', [['-M', '.'], ['-h']]);
command(git, 'diff', [['-M', '%'], ['-h']]);
command(git, 'diff', [['-M', '.%'], ['-h']]);
command(git, 'diff', [['-M', '0.5'], ['-h']]);
command(git, 'diff', [['-M', '50%'], ['-h']]);
command(git, 'diff', [['-M', '123456789012345678901234567890'], ['-h']]);
command(git, 'diff', [['-M']]);
command(git, 'diff', [['-M', dynamic]]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['-M', 'bad'], ['-h']]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['-h'], ['-M', 'bad']]);
command(git, 'diff', [['--find-copies', ''], ['-h']]);
command(git, 'diff', [['--find-copies', '.'], ['-h']]);
command(git, 'diff', [['--find-copies', '%'], ['-h']]);
command(git, 'diff', [['--find-copies', '.%'], ['-h']]);
command(git, 'diff', [['--find-copies', '0.5'], ['-h']]);
command(git, 'diff', [['--find-copies', '50%'], ['-h']]);
command(git, 'diff', [['--find-copies', '123456789012345678901234567890'], ['-h']]);
command(git, 'diff', [['--find-copies']]);
command(git, 'diff', [['--find-copies', dynamic]]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['--find-copies', 'bad'], ['-h']]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['-h'], ['--find-copies', 'bad']]);
command(git, 'diff', [['-C', ''], ['-h']]);
command(git, 'diff', [['-C', '.'], ['-h']]);
command(git, 'diff', [['-C', '%'], ['-h']]);
command(git, 'diff', [['-C', '.%'], ['-h']]);
command(git, 'diff', [['-C', '0.5'], ['-h']]);
command(git, 'diff', [['-C', '50%'], ['-h']]);
command(git, 'diff', [['-C', '123456789012345678901234567890'], ['-h']]);
command(git, 'diff', [['-C']]);
command(git, 'diff', [['-C', dynamic]]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['-C', 'bad'], ['-h']]);
// @ts-expect-error A reached rename score does not accept arbitrary text.
command(git, 'diff', [['-h'], ['-C', 'bad']]);
// @ts-expect-error Only break-rewrites accepts a slash-separated pair.
command(git, 'diff', [['-M', '/']]);
// @ts-expect-error Only break-rewrites accepts a slash-separated pair.
command(git, 'diff', [['--find-renames', '/']]);
// @ts-expect-error Only break-rewrites accepts a slash-separated pair.
command(git, 'diff', [['-C', '/']]);
// @ts-expect-error Only break-rewrites accepts a slash-separated pair.
command(git, 'diff', [['--find-copies', '/']]);
command(git, 'diff', [['-B', '50%/60%']]);
command(git, 'diff', [['-B', '/']]);
// @ts-expect-error At most one slash separates the two scores.
command(git, 'diff', [['-B', '//']]);
command(git, 'diff', [['--break-rewrites', '50%/60%']]);
command(git, 'diff', [['--break-rewrites', '/']]);
// @ts-expect-error At most one slash separates the two scores.
command(git, 'diff', [['--break-rewrites', '//']]);
command(git, 'log', [['--find-renames', 'bad'], ['-h']]);
command(git, 'blame', [['-C', 'bad'], ['-h']]);
command(git, 'blame', [['-M', 'bad'], ['-h']]);
command(git, 'blame', [['-h'], ['--find-copies', 'bad']]);
// @ts-expect-error Long aliases retain the common callback even when short aliases are shadowed.
command(git, 'blame', [['--find-copies', 'bad'], ['-h']]);
command(git, 'difftool', [['--find-renames', 'bad'], ['--tool-help']]);
// @ts-expect-error Clearing tool-help restores the delegated score callback.
command(git, 'difftool', [['--find-renames', 'bad'], ['--tool-help'], ['--no-tool-help']]);
declare const scoreFlag: '--find-renames' | '--break-rewrites';
// @ts-expect-error Every flag-union alternative must accept the supplied score grammar.
command(git, 'diff', [[scoreFlag, '/']]);

command(git, 'pickaxe', [['-M', 'bad'], ['-h']]);
command(git, 'pickaxe', [['-C', 'bad'], ['-h']]);
declare const symbolicPercent: `${number}%`;
command(git, 'diff', [['-M', symbolicPercent]]);
// @ts-expect-error A percent must terminate the score even with a long concrete suffix.
command(git, 'diff', [['-M', '%1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111']]);

// @ts-expect-error A later valid occurrence cannot erase an earlier callback error.
command(git, 'diff', [['-M', 'bad'], ['-M', '50']]);
// @ts-expect-error A later disabling option cannot skip an already reached callback.
command(git, 'diff', [['-M', 'bad'], ['--no-renames']]);
