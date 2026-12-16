import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { GitCommandArgument } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'diff-tree', [['--help-all']]);
command(git, 'diff-tree', [['--name-only'], { operand: 'HEAD' }]);
// @ts-expect-error Full usage must be the sole word.
command(git, 'diff-tree', [['--help-all'], { operand: 'HEAD' }]);
// @ts-expect-error Multiword full-help is not an exit from normal option parsing.
command(git, 'diff-tree', [['--name-only'], ['--help-all']]);
// @ts-expect-error Full usage is value-less.
command(git, 'diff-tree', [['--help-all', true]]);
// @ts-expect-error An invalid enum is still rejected before full usage.
command(git, 'diff-tree', [['--diff-algorithm', 'invalid'], ['--help-all']]);
export const diffTreeDynamicWordDiff: readonly GitCommandArgument<'diff-tree'>[] = [['--word-diff', 'porcelain']];
// @ts-expect-error Dynamic public argument arrays retain allowed-value enumerations.
export const diffTreeInvalidDynamicWordDiff: readonly GitCommandArgument<'diff-tree'>[] = [['--word-diff', 'invalid']];
