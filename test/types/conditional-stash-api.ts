import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
// These child options are ignored when refs/stash does not exist.
command(git, 'stash list', [['--color', 'bad']]);
command(git, 'stash list', [['--graph'], ['--reverse']]);
command(git, 'stash list', [['--max-count', 'not-a-number']]);
command(git, 'stash list', [['--decorate', dynamic]]);
command(git, 'stash list', [['--diff-algorithm', 'invalid']]);
command(git, 'stash list', [['--format', '%gs']]);
command(git, 'stash list', [['--'], ['--color', 'bad']]);
// @ts-expect-error A dash operand before ["--"] is refused, as at runtime; spell an option as a tuple.
command(git, 'stash list', [{ operand: '--unknown' }]);
command(git, 'stash', [{ operand: 'list' }, ['--graph']]);
// Unconditional help exits even before the repository-ref gate.
command(git, 'stash list', [['--decorate', 'bad'], ['--help']]);
command(git, 'stash list', [['-h'], { operand: '-no-color' }]);
// @ts-expect-error Native typo detection runs before checking refs/stash.
command(git, 'stash list', [{ operand: '-no-color' }]);
// @ts-expect-error Representation checks still apply after help.
command(git, 'stash list', [['-h'], ['--format', 'x\0y']]);
// @ts-expect-error An option value must have its declared primitive shape.
command(git, 'stash list', [['--max-count', {}]]);
// @ts-expect-error Tuple option names must be declared; raw words use operand objects.
command(git, 'stash list', [['--unknown']]);

import type { CheckedCommandArguments } from '../../src/commands/types.js';
type Check<T extends true> = T;
export type ConditionalPinnedSourceProfiles = readonly [
  Check<[CheckedCommandArguments<'stash list', [['--decorate', 'bad']], {booleanSource:'modern'}>] extends [never] ? false : true>,
  Check<[CheckedCommandArguments<'stash list', [['--max-count', 'bad']], {integerProfile:'bounded', decimalCallbacks:{'revision-count':'modern'}}>] extends [never] ? false : true>,
  Check<[CheckedCommandArguments<'stash', [{operand:'list'}, ['--decorate', 'bad']], {integerProfile:'bounded', booleanSource:'modern'}>] extends [never] ? false : true>,
  Check<[CheckedCommandArguments<'stash list', [{operand:'-no-color'}], {integerProfile:'bounded', decimalCallbacks:{}}>] extends [never] ? true : false>,
];
