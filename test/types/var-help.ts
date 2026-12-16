import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'var', [['-h']]);
command(git, 'var', [['--help-all']]);
command(git, 'var', [{ operand: '-h' }]);
command(git, 'var', [{ operand: '--help-all' }]);
command(git, 'var', [['-l']]);
command(git, 'var', [{ operand: 'GIT_EDITOR' }]);
command(git, 'var', [['--help'], ['--man']]);
declare const varUsage: '-h' | '--help-all';
command(git, 'var', [[varUsage]]);
command(git, 'var', [{ operand: varUsage }]);
declare const varQueryOrUsage: 'GIT_EDITOR' | '-h';
command(git, 'var', [{ operand: varQueryOrUsage }]);
declare const varInvalidUsage: '-h' | 'ordinary';
// @ts-expect-error Every operand union arm must be a supported variable or sole usage word.
command(git, 'var', [{ operand: varInvalidUsage }]);
// @ts-expect-error One raw argument is required.
command(git, 'var', []);
// @ts-expect-error Unknown variable.
command(git, 'var', [{ operand: 'ordinary' }]);
// @ts-expect-error Canonical usage words cannot hide another argument.
command(git, 'var', [['-h'], { operand: 'GIT_EDITOR' }]);
// @ts-expect-error Tagged usage words cannot hide another argument.
command(git, 'var', [{ operand: '--help-all' }, { operand: 'GIT_EDITOR' }]);
// @ts-expect-error A listing takes no variable.
command(git, 'var', [['-l'], { operand: 'GIT_EDITOR' }]);
// @ts-expect-error Documentation dispatch is first-word-only.
command(git, 'var', [{ operand: 'GIT_EDITOR' }, ['--help']]);
// @ts-expect-error No separator option.
command(git, 'var', [['--']]);
// @ts-expect-error A flag takes no attached value.
command(git, 'var', [['-h', true]]);
// @ts-expect-error No union arm permits a second word.
command(git, 'var', [[varUsage], { operand: 'ignored' }]);

declare const varListingOrUsage: '-h' | '-l';
command(git, 'var', [[varListingOrUsage]]);
declare const varUsageOrDocumentation: '-h' | '--help';
command(git, 'var', [[varUsageOrDocumentation]]);
// @ts-expect-error A mixed valid mode still cannot hide another argument.
command(git, 'var', [[varListingOrUsage], { operand: 'ignored' }]);
