import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'blame', [{ operand: 'tracked' }]);
command(git, 'annotate', [['--'], { operand: 'tracked' }, { operand: 'HEAD' }]);
command(git, 'blame', [['--line-porcelain'], ['--no-porcelain'], ['--progress'], { operand: 'tracked' }]);
// @ts-expect-error Explicit progress conflicts with porcelain output.
command(git, 'blame', [['--porcelain'], ['--progress'], { operand: 'tracked' }]);
// @ts-expect-error The legacy two-word form after -- cannot have earlier operands.
command(git, 'blame', [{ operand: 'HEAD' }, ['--'], { operand: 'tracked' }, { operand: 'HEAD' }]);
command(git, 'grep', [['-12'], { operand: 'pattern' }]);
command(git, 'grep', [['-001'], { operand: 'pattern' }]);
// @ts-expect-error Numeric shorthand consists of decimal digits only.
command(git, 'grep', [['-1.5'], { operand: 'pattern' }]);
// @ts-expect-error Numeric shorthand is scoped to native number callbacks.
command(git, 'archive', [['-12', 1], ['--list']]);
// @ts-expect-error Grep requires a pattern.
command(git, 'grep', []);
// @ts-expect-error Explicit exclude-standard requires untracked input.
command(git, 'grep', [['--no-exclude-standard'], { operand: 'pattern' }]);
command(git, 'grep', [['--max-count', 0], ['--cached'], ['--untracked'], { operand: 'pattern' }]);
// @ts-expect-error Nonzero-limit grep rejects multiple source modes.
command(git, 'grep', [['--cached'], ['--untracked'], { operand: 'pattern' }]);
command(git, 'format-patch', [['-n'], ['-N'], ['-k'], ['--stdout']]);
// @ts-expect-error Explicit numbered subjects conflict with keeping subjects.
command(git, 'format-patch', [['-n'], ['-k'], ['--stdout']]);
// @ts-expect-error Callback rejects the second output directory immediately.
command(git, 'format-patch', [['-o', 'out'], ['-o', 'out']]);
// @ts-expect-error Thread style callback is case sensitive.
command(git, 'format-patch', [['--thread', 'DEEP']]);
command(git, 'archive', [['-123'], ['--list']]);
command(git, 'archive', [['--list'], ['--exec', 'ignored']]);
// @ts-expect-error Listing does not accept a tree.
command(git, 'archive', [['--list'], { operand: 'HEAD' }]);
// @ts-expect-error Archive creation requires a tree.
command(git, 'archive', []);

// Bounded parsers reject overflow; unknown older parser/C-long alternatives defer to runtime.
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'grep', [['--threads', 2147483648], { operand: 'pattern' }]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'grep', [['--max-count', 2147483648], ['--max-count', 0], { operand: 'pattern' }]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'grep', [['-m', -2147483649], { operand: 'pattern' }]);
command(git, 'grep', [['--max-count', 0], ['--threads', -2147483648], { operand: 'pattern' }]);
command(git, 'grep', [['--max-count', 0], ['--threads', 2147483647], { operand: 'pattern' }]);

// Native help exits the first format-patch pass before final subject/cover rules.
command(git, 'format-patch', [['-n'], ['-k'], ['-h']]);
command(git, 'format-patch', [['--cover-from-description', 'invalid'], ['-h']]);
command(git, 'format-patch', [['--color', 'invalid'], ['-h']]);
command(git, 'format-patch', [['-h'], ['--thread', 'invalid']]);
command(git, 'format-patch', [['-G', '-n'], { operand: 'x' }, ['--stdout']]);
// @ts-expect-error The thread callback fails before reaching later help.
command(git, 'format-patch', [['--thread', 'invalid'], ['-h']]);
// @ts-expect-error Earlier directory callbacks reject repetition before help.
command(git, 'format-patch', [['-o', 'out'], ['-o', 'out'], ['-h']]);

import type { CheckedCommandArguments } from '../../src/commands/types.js';
type ProfileCheck<T extends true> = T;
export type FormatPatchIntegerSourceProfiles = readonly [
  ProfileCheck<[CheckedCommandArguments<'format-patch', [['--stdout'], ['--start-number', '2147483648'], {operand:'HEAD..HEAD'}]>] extends [never] ? false : true>,
  ProfileCheck<[CheckedCommandArguments<'format-patch', [['--stdout'], ['--start-number', '2147483648'], {operand:'HEAD..HEAD'}], {integerProfile:'bounded'}>] extends [never] ? true : false>,
  ProfileCheck<[CheckedCommandArguments<'format-patch', [['--stdout'], ['--start-number', '2147483648'], {operand:'HEAD..HEAD'}], {integerProfile:'decimal-cast'}>] extends [never] ? false : true>,
  ProfileCheck<[CheckedCommandArguments<'format-patch', [['--stdout'], ['--start-number', '2147483648'], ['-h']], {integerProfile:'bounded', decimalCallbacks:{'revision-count':'legacy'}}>] extends [never] ? true : false>,
];
