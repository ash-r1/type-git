// The revision-walking commands keep --end-of-options for setup_revisions: after the marker an
// option tuple (even after ["--"]) and an operand "--" before the separator are refused at run
// time (src/commands/kept-end-of-options.test.ts), and the command types refuse them too.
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
type E = ['--end-of-options'];
type W = { operand: '--' };

export type KeptEndOfOptionsCases = readonly [
  Check<Accepted<'log', [E, { operand: 'HEAD' }]>>,
  Check<Accepted<'log', [E, { operand: '-x' }]>>,
  Check<Accepted<'log', [E, { operand: 'HEAD' }, ['--'], { operand: 'a' }]>>,
  Check<Accepted<'log', [E, ['--'], W]>>,
  Check<Accepted<'log', [['--oneline'], E, { operand: 'HEAD' }]>>,
  Check<Accepted<'log', [['-h'], E, ['--oneline']]>>,
  Check<Refused<'log', [E, ['--oneline']]>>,
  Check<Refused<'log', [E, { operand: 'HEAD' }, ['--'], ['--oneline']]>>,
  Check<Refused<'log', [E, W]>>,
  Check<Refused<'log', [E, { operand: 'HEAD' }, W]>>,
  Check<Refused<'log', [E, E]>>,
  Check<Refused<'log', [E, { operand: 'a' } | W]>>,
  Check<Accepted<'log', [E, { operand: 'a' } | { operand: 'b' }]>>,
  Check<Refused<'show', [E, ['--stat']]>>,
  Check<Refused<'whatchanged', [['--i-still-use-this'], E, ['-p']]>>,
  Check<Accepted<'whatchanged', [['--i-still-use-this'], E, { operand: 'HEAD' }]>>,
  Check<Refused<'show', [E, W]>>,
  Check<Accepted<'show', [E, { operand: 'HEAD' }]>>,
  Check<Refused<'reflog', [E, ['--all']]>>,
  Check<Refused<'reflog', [{ operand: 'show' }, E, ['--all']]>>,
  Check<Accepted<'reflog', [{ operand: 'show' }, E, { operand: 'HEAD' }]>>,
  Check<Refused<'stash', [{ operand: 'show' }, E, ['-p']]>>,
  Check<Refused<'stash', [{ operand: 'list' }, E, W]>>,
  Check<Accepted<'stash', [{ operand: 'show' }, E, { operand: 'stash@{0}' }]>>,
];
