import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'refs', [{ operand: 'list' }, ['--count', 1]]);
command(git, 'refs', [{ operand: 'verify' }, ['--verbose']]);
command(git, 'refs', [{ operand: 'list' }, ['--shell'], ['--python'], ['-h']]);
command(git, 'refs', [['-h'], { operand: 'list' }, ['--count', 'bad']]);
command(git, 'refs', [{ operand: '--help-all' }, { operand: 'list' }, ['--count', 'bad']]);
// @ts-expect-error First-word --help selects git-help, where the child --count option is unknown.
command(git, 'refs', [['--help'], { operand: 'list' }, ['--count', 'bad']]);
command(git, 'refs', [['--help'], ['-h'], { operand: 'list' }, ['--count', 'bad']]);
// @ts-expect-error Mandatory native selection stops at an unknown operand before help.
command(git, 'refs', [{ operand: 'unknown' }, ['-h']]);
// @ts-expect-error The marker ends the mandatory parent pass before selection.
command(git, 'refs', [['--'], { operand: 'list' }]);
// @ts-expect-error --end-of-options also ends the mandatory parent pass.
command(git, 'refs', [{ operand: '--end-of-options' }, { operand: 'list' }]);
// @ts-expect-error OPTION_SUBCOMMAND matches exact names, without abbreviation.
command(git, 'refs', [{ operand: 'ver' }, ['-h']]);
// @ts-expect-error The selected child parser rejects malformed count before help.
command(git, 'refs', [{ operand: 'list' }, ['--count', 'bad'], ['-h']]);
// @ts-expect-error The child final rule rejects multiple quote styles.
command(git, 'refs', [{ operand: 'list' }, ['--shell'], ['--python']]);
// @ts-expect-error The selected child requires an existing-ref operand syntactically.
command(git, 'refs', [{ operand: 'exists' }]);
// @ts-expect-error Required subcommand selection also applies to an empty argv.
command(git, 'refs', []);
declare const operation: string;
command(git, 'refs', [{ operand: operation }, ['-h']]);

command(git, 'refs', [{ operand: 'verify' }, { operand: '--help' }]);
command(git, 'refs verify', [{ operand: '--help' }]);
declare const uncertain: 'list' | 'unknown';
// @ts-expect-error An invalid literal union member cannot be erased by a valid selection.
command(git, 'refs', [{ operand: uncertain }, ['-h']]);

command(git, 'refs', [{ operand: 'verify' }, ['--help-all']]);

import type { CheckedCommandArguments } from '../../src/commands/types.js';
type Assert<T extends true> = T;
type ParentCountHelp = readonly [{ readonly operand: 'list' }, readonly ['--count', '2147483648'], readonly ['-h']];
export type MandatoryBoundedContext = Assert<[CheckedCommandArguments<'refs', ParentCountHelp, { integerProfile: 'bounded' }>] extends [never] ? true : false>;
export type MandatoryNarrowingContext = Assert<[CheckedCommandArguments<'refs', ParentCountHelp, { integerProfile: 'decimal-cast' }>] extends [never] ? false : true>;
