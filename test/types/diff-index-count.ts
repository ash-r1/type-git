import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'diff-index', [{ operand: 'HEAD' }]);
command(git, 'diff-index', [['--max-count', '-1'], { operand: 'HEAD' }]);
command(git, 'diff-index', [['--max-count', '1'], ['--max-count', '-1'], { operand: 'HEAD' }]);
command(git, 'diff-index', [['-n', '0'], ['--max-count', '-1'], { operand: 'HEAD' }]);
// Legacy atoi can wrap this to the default sentinel; actual Git owns its parser profile.
command(git, 'diff-index', [['--max-count', '4294967295'], { operand: 'HEAD' }]);
command(git, 'diff-index', [['-h'], ['--max-count', '1'], { operand: 'HEAD' }]);
command(git, 'diff-index', [['--max-count', '1'], ['-h'], { operand: 'HEAD' }]);
// @ts-expect-error A final zero is a revision filtering parameter.
command(git, 'diff-index', [['--max-count', '0'], { operand: 'HEAD' }]);
// @ts-expect-error A final positive count is a revision filtering parameter.
command(git, 'diff-index', [['--max-count', '1'], { operand: 'HEAD' }]);
// @ts-expect-error Negative values other than the default sentinel are rejected too.
command(git, 'diff-index', [['--max-count', '-2'], { operand: 'HEAD' }]);
// @ts-expect-error A later short count replaces the earlier default sentinel.
command(git, 'diff-index', [['--max-count', '-1'], ['-n', '1'], { operand: 'HEAD' }]);
declare const uncertainCount: '-1' | '1';
// @ts-expect-error A known input union includes a final non-sentinel alternative.
command(git, 'diff-index', [['--max-count', uncertainCount], { operand: 'HEAD' }]);
