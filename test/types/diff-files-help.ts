import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { GitCommandArgument } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'diff-files', [['--help-all']]);
command(git, 'diff-files', [['--name-only'], { operand: 'file' }]);
// @ts-expect-error Full usage must be the sole word.
command(git, 'diff-files', [['--help-all'], { operand: 'file' }]);
// @ts-expect-error Multiword full-help is not an exit from normal option parsing.
command(git, 'diff-files', [['--name-only'], ['--help-all']]);
// @ts-expect-error Full usage is value-less.
command(git, 'diff-files', [['--help-all', true]]);
// @ts-expect-error An invalid enum is still rejected before full usage.
command(git, 'diff-files', [['--diff-algorithm', 'invalid'], ['--help-all']]);
export const dynamicWordDiff: readonly GitCommandArgument<'diff-files'>[] = [['--word-diff', 'porcelain']];
// @ts-expect-error Dynamic public argument arrays retain allowed-value enumerations.
export const invalidDynamicWordDiff: readonly GitCommandArgument<'diff-files'>[] = [['--word-diff', 'invalid']];
