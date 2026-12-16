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
