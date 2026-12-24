// A dash word after --end-of-options that no ref can hold is refused in log and stash show; a
// word a ref may hold, or one with revision syntax, is left to Git.
import type {
  CheckedCommandArguments,
  GitCommandArgument,
  GitCommandName,
} from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [
  CheckedCommandArguments<C, A>,
] extends [never]
  ? false
  : true;
type Refused<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> =
  Accepted<C, A> extends false ? true : false;

export type EndOfOptionsDashWordCases = readonly [
  Check<Refused<'log', [['--end-of-options'], { operand: '-x.lock' }]>>,
  Check<Refused<'log', [['--end-of-options'], { operand: 'HEAD' }, { operand: '-x y' }]>>,
  Check<Refused<'log', [['--end-of-options'], { operand: '-x/' }, ['--'], { operand: 'a' }]>>,
  Check<Refused<'log', [['--end-of-options'], { operand: '-x\ty' }]>>,
  Check<Refused<'log', [['--end-of-options'], { operand: '-x' | '-x*' }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: '-x' }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: '-x.locky' }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: '-x.' }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: '-x^{/a b}' }]>>,
  Check<Accepted<'log', [['--end-of-options'], ['--'], { operand: '-x y' }]>>,
  Check<Accepted<'log', [['--ignore-missing'], ['--end-of-options'], { operand: '-x.lock' }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: string }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: `-${string} y` }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: `-${string}.lock` }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: `-${string}/` }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: `-x ${string}` }]>>,
  Check<Refused<'log', [['--end-of-options'], { operand: `-${string} y` | '-x*' }]>>,
  Check<Refused<'stash show', [['--end-of-options'], { operand: '-x.lock' }]>>,
  Check<Refused<'stash show', [['-p'], ['--end-of-options'], { operand: '-x//y' }]>>,
  Check<Accepted<'stash show', [['--end-of-options'], { operand: '-x' }]>>,
  Check<Accepted<'stash show', [['--end-of-options'], ['--'], { operand: '-x.lock' }]>>,
];
