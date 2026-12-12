import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { GitCommandArgument } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'rev-list', [['--help-all']]);
command(git, 'rev-list', [['--count'], { operand: 'HEAD' }]);
// @ts-expect-error Full usage must be the sole word.
command(git, 'rev-list', [['--help-all'], { operand: 'HEAD' }]);
// @ts-expect-error Multiword full-help is not an exit from normal option parsing.
command(git, 'rev-list', [['--count'], ['--help-all']]);
// @ts-expect-error Full usage is value-less.
command(git, 'rev-list', [['--help-all', true]]);
// @ts-expect-error An invalid callback is still rejected before full usage.
command(git, 'rev-list', [['--disk-usage', 'invalid'], ['--help-all']]);
export const dynamicDiskUsage: readonly GitCommandArgument<'rev-list'>[] = [['--disk-usage', 'human']];
// @ts-expect-error The public argument union preserves existing allowed-value enumerations.
export const invalidDynamicDiskUsage: readonly GitCommandArgument<'rev-list'>[] = [['--disk-usage', 'invalid']];
