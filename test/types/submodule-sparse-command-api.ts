import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'submodule', []);
command(git, 'submodule update', [['--init'], ['--filter', 'blob:none']]);
command(git, 'submodule update', [['--require-init'], ['--filter', 'blob:none']]);
command(git, 'submodule--helper update', [['--require-init'], ['--no-init'], ['--filter', 'blob:none']]);
// @ts-expect-error The shell frontend does not recognize helper negations.
command(git, 'submodule update', [['--no-init']]);
// @ts-expect-error Filters require initialization.
command(git, 'submodule update', [['--filter', 'blob:none']]);
// @ts-expect-error The shell foreach parser rejects a separator.
command(git, 'submodule foreach', [['--'], { operand: 'true' }]);
command(git, 'submodule--helper foreach', [['--'], { operand: 'true' }]);
command(git, 'submodule deinit', [['--all']]);
// @ts-expect-error Deinit needs explicit paths or all.
command(git, 'submodule deinit', []);
// @ts-expect-error Explicit branches and defaults conflict, including empty values.
command(git, 'submodule set-branch', [['--branch', ''], ['--default'], { operand: 'module' }]);
// @ts-expect-error Separate short branch values cannot be empty in the shell frontend.
command(git, 'submodule set-branch', [['-b', ''], { operand: 'module' }]);
command(git, 'submodule summary', [['--cached'], ['--files'], ['--summary-limit', 0]]);
// @ts-expect-error Without the early zero limit return, the input modes conflict.
command(git, 'submodule summary', [['--cached'], ['--files']]);
// @ts-expect-error Clone requires a URL and nonempty destination.
command(git, 'submodule--helper clone', []);
command(git, 'submodule--helper gitdir', [{ operand: 'module' }]);
command(git, 'submodule--helper push-check', [{ operand: 'HEAD' }, { operand: 'origin' }]);
command(git, 'submodule--helper migrate-gitdir-configs', [{ operand: 'ignored' }]);
command(git, 'sparse-checkout list', [{ operand: 'ignored' }]);
command(git, 'sparse-checkout set', [['--stdin'], { operand: 'ignored' }]);
command(git, 'sparse-checkout clean', []);
// @ts-expect-error The root dispatcher requires an operation.
command(git, 'sparse-checkout', []);
// @ts-expect-error Leading cached is limited to status and summary.
command(git, 'submodule', [['--cached'], { operand: 'update' }]);
// The selected helper may accept the short alias.
command(git, 'submodule update', [['-i']]);
command(git, 'submodule update', [['-i'], ['--init']]);
// The newer helper accepts either spelling; the older profile is asserted below.
command(git, 'submodule update', [['--init'], ['-i']]);

import type { CheckedCommandArguments } from '../../src/commands/types.js';
type Check<T extends true> = T;
type Accepted<A extends readonly import('../../src/commands/types.js').GitCommandArgument<'submodule update'>[], P extends import('../../src/commands/gui-syntax.js').CommandGrammarContext> = [CheckedCommandArguments<'submodule update', A, P>] extends [never] ? false : true;
export type SubmoduleInitSourceCases = readonly [
  Check<Accepted<[['-i']], {submoduleInitAlias: true}>>,
  Check<Accepted<[['-i']], {submoduleInitAlias: false}> extends false ? true : false>,
  Check<Accepted<[['-i'], ['--init']], {submoduleInitAlias: false}>>,
  Check<Accepted<[['--init'], ['-i']], {submoduleInitAlias: false}> extends false ? true : false>,
  Check<Accepted<[['--init'], ['-i']], {submoduleInitAlias: true}>>,
  Check<[CheckedCommandArguments<'submodule--helper update', [['-i'], ['--no-init'], ['--filter', 'blob:none']], {submoduleInitAlias: true}>] extends [never] ? true : false>,
  Check<[CheckedCommandArguments<'submodule--helper update', [['-i'], ['--init']], {submoduleInitAlias: false}>] extends [never] ? true : false>,
  Check<[CheckedCommandArguments<'submodule--helper update', [['-h'], ['-i']], {submoduleInitAlias: false}>] extends [never] ? false : true>,
];

export type SubmoduleAliasUnionControls = readonly [
  Check<[CheckedCommandArguments<'submodule update' | 'submodule--helper update', [['-i'], ['--init']], {submoduleInitAlias: false}>] extends [never] ? true : false>,
  Check<[CheckedCommandArguments<'submodule--helper update', [readonly ['-i'] | readonly ['-h']], {submoduleInitAlias: false}>] extends [never] ? true : false>,
];
