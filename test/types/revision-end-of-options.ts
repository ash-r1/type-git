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
// @ts-expect-error setup_revisions takes a raw "--" word as the separator; spell it ["--"].
command(git, 'log', [['--end-of-options'], { operand: 'HEAD' }, { operand: '--' }]);
// @ts-expect-error Option words cannot follow the marker.
command(git, 'log', [['--end-of-options'], { operand: 'HEAD' }, ['--stat']]);
command(git, 'shortlog', [['--end-of-options'], { operand: 'HEAD' }, ['--'], { operand: 'f' }]);
// @ts-expect-error Git 2.55 shortlog reads a later dash word as an option again.
command(git, 'shortlog', [['--end-of-options'], { operand: '--summary' }]);
