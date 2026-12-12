import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;

command(git, 'log', [['-3'], { operand: 'HEAD' }]);
command(git, 'show', [['-3'], { operand: 'HEAD' }]);
command(git, 'rev-list', [['-3'], { operand: 'HEAD' }]);
command(git, 'whatchanged', [['-3'], ['--i-still-use-this'], { operand: 'HEAD' }]);
// Older selected Git does not require a deprecation opt-in.
command(git, 'whatchanged', [['-3'], { operand: 'HEAD' }]);
command(git, 'shortlog', [['-3'], { operand: 'HEAD' }]);
command(git, 'reflog', [['-3'], { operand: 'HEAD' }]);
command(git, 'reflog show', [['-3'], { operand: 'HEAD' }]);
command(git, 'format-patch', [['-3'], ['--stdout'], { operand: 'HEAD' }]);
command(git, 'diff', [['-3']]);
command(git, 'diff-files', [['-3']]);
command(git, 'diff-tree', [['-3'], { operand: 'HEAD' }]);
command(git, 'blame', [['-3'], { operand: 'HEAD' }, ['--'], { operand: 'file' }]);
command(git, 'annotate', [['-3'], { operand: 'HEAD' }, ['--'], { operand: 'file' }]);
command(git, 'fast-export', [['-3'], { operand: 'HEAD' }]);
command(git, 'stash show', [['-3']]);
command(git, 'last-modified', [['-3'], { operand: 'HEAD' }, ['--'], { operand: 'file' }]);
command(git, 'pickaxe', [['-3'], { operand: 'HEAD' }, ['--'], { operand: 'file' }]);

// Shorthand is checked decimal on every selected Git, including legacy atoi families.
command(git, 'log', [['-0'], { operand: 'HEAD' }]);
command(git, 'log', [['-01'], { operand: 'HEAD' }]);
command(git, 'log', [['-2147483647'], { operand: 'HEAD' }]);
// @ts-expect-error Invalid count shorthand or signed-int overflow.
command(git, 'log', [['-2147483648'], { operand: 'HEAD' }]);
// @ts-expect-error Invalid count shorthand or signed-int overflow.
command(git, 'log', [['-999999999999999999999'], { operand: 'HEAD' }]);
// @ts-expect-error Invalid count shorthand or signed-int overflow.
command(git, 'log', [['-3.5'], { operand: 'HEAD' }]);
// @ts-expect-error Invalid count shorthand or signed-int overflow.
command(git, 'log', [['-1e2'], { operand: 'HEAD' }]);
// @ts-expect-error Invalid count shorthand or signed-int overflow.
command(git, 'log', [['-0x10'], { operand: 'HEAD' }]);
// @ts-expect-error Invalid count shorthand or signed-int overflow.
command(git, 'log', [['-1x'], { operand: 'HEAD' }]);
// @ts-expect-error Shorthand has no separate value word.
command(git, 'log', [['-3', '4'], { operand: 'HEAD' }]);

// The initial log parser exits before validating retained numeric words.
command(git, 'log', [['-2147483648'], ['-h']]);
command(git, 'log', [['-h'], ['-2147483648']]);
command(git, 'shortlog', [['-h'], ['-2147483648']]);
// @ts-expect-error Shortlog checks a count encountered before its help exit.
command(git, 'shortlog', [['-2147483648'], ['-h']]);
command(git, 'log', [['-3'], ['--max-count', '0'], { operand: 'HEAD' }]);
command(git, 'log', [['--max-count', '0'], ['-3'], { operand: 'HEAD' }]);
command(git, 'log', [{ operand: 'HEAD' }, ['--'], { operand: '-2147483648' }]);

command(git, 'cherry-pick', [['-3'], { operand: 'baseline..side' }]);
command(git, 'revert', [['-3'], { operand: 'baseline' }]);
command(git, 'replay', [['-3'], ['--onto', 'baseline'], { operand: 'baseline..side' }]);
command(git, 'backfill', [['-3']]);
