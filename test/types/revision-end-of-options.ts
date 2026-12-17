import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
// Words after --end-of-options are operands, even when they look like options.
command(git, 'log', [{ operand: '--end-of-options' }, { operand: '--bogus' }]);
command(git, 'log', [{ operand: 'HEAD' }, { operand: '--end-of-options' }, { operand: '--bogus' }]);
command(git, 'log', [
  { operand: '--end-of-options' },
  { operand: '--bogus' },
  ['--'],
  { operand: 'path' },
]);
// @ts-expect-error A deferred unknown long option still fails the final usage check.
command(git, 'log', [{ operand: '--bogus' }, { operand: '--end-of-options' }, { operand: 'HEAD' }]);
// @ts-expect-error A deferred unknown short cluster still fails the final usage check.
command(git, 'log', [{ operand: '-Q' }, { operand: '--end-of-options' }, { operand: 'HEAD' }]);
// @ts-expect-error The path boundary does not hide a deferred unknown before --end-of-options.
command(git, 'log', [
  { operand: '--bogus' },
  { operand: '--end-of-options' },
  ['--'],
  { operand: 'path' },
]);
// The marker spelled as an option: setup_revisions reads every later word as a revision.
command(git, 'log', [['--end-of-options'], { operand: 'HEAD' }]);
command(git, 'show', [['-p'], ['--end-of-options'], { operand: '-x' }, ['--'], { operand: 'f' }]);
command(git, 'whatchanged', [['--i-still-use-this'], ['--end-of-options'], { operand: 'HEAD' }]);
// @ts-expect-error A word that never resolves starts the paths, so a later marker is refused.
command(git, 'log', [{ operand: '~1' }, ['--end-of-options']]);
command(git, 'shortlog', [['--end-of-options'], { operand: 'HEAD' }, ['--'], { operand: 'f' }]);
// @ts-expect-error Git 2.55 shortlog reads a later dash word as an option again.
command(git, 'shortlog', [['--end-of-options'], { operand: '--summary' }]);
// A word that never resolves starts the paths, and a dash word there is not a path.
// @ts-expect-error The dash word after "~1" is refused.
command(git, 'log', [['--end-of-options'], { operand: '~1' }, { operand: '-p' }]);
// @ts-expect-error The same holds for diff-index.
command(git, 'diff-index', [
  ['--end-of-options'],
  { operand: 'HEAD' },
  { operand: '~1' },
  { operand: '-p' },
]);
// A ref named "-p" may exist, so after a word that may resolve it is left to Git.
command(git, 'log', [['--end-of-options'], { operand: 'HEAD' }, { operand: '-p' }]);
// @ts-expect-error A word that starts with "^" and never resolves leaves diff-index no tree.
command(git, 'diff-index', [{ operand: 'HEAD' }, { operand: '^^' }]);
// @ts-expect-error diff-tree likewise.
command(git, 'diff-tree', [{ operand: 'HEAD' }, { operand: '^^' }]);
// After a tree and a word that is not a revision, a file named "^^" may exist.
command(git, 'diff-index', [{ operand: 'HEAD' }, { operand: 'f' }, { operand: '^^' }]);
// A file named "^^" may exist, so log leaves it to Git.
command(git, 'log', [{ operand: 'HEAD' }, { operand: '^^' }]);
// @ts-expect-error --ignore-missing does not skip a malformed parent number.
command(git, 'diff-files', [['--ignore-missing'], { operand: 'HEAD^-0' }, ['--']]);
// @ts-expect-error A lone "^" as the second word leaves diff-index no tree or is a bad revision.
command(git, 'diff-index', [{ operand: 'HEAD' }, { operand: '^' }]);
// @ts-expect-error A bare ".." is a path without "--", even after --ignore-missing.
command(git, 'log', [
  ['--ignore-missing'],
  ['--end-of-options'],
  { operand: 'HEAD' },
  { operand: '..' },
  { operand: '-x' },
]);
// @ts-expect-error --ignore-missing does not skip a malformed parent number after the marker.
command(git, 'diff-tree', [
  ['--ignore-missing'],
  { operand: 'HEAD' },
  ['--end-of-options'],
  { operand: 'HEAD^-0' },
  { operand: '-x' },
]);
// @ts-expect-error A range with a side that cannot resolve gets the "^-" check of the whole word.
command(git, 'log', [{ operand: '.x..HEAD:f^-0' }, ['--']]);
// A "^-" inside a path can resolve as part of a range.
command(git, 'log', [{ operand: 'HEAD:f^-0..HEAD' }, ['--']]);
declare const parent: `HEAD^-${number}`;
// A template parent number stays a runtime check.
command(git, 'log', [['--ignore-missing'], { operand: parent }, ['--']]);
