// The priority parse-options commands consume --end-of-options and leave a later "--" to their
// operand phase: checkout reads the first as its boundary, reset one at index 0 or 1, stash push
// only a first word, and the others read it as an operand word (see
// test/fixtures/end-of-options-operand-phase-corpus.json).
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

export type EndOfOptionsOperandPhaseCases = readonly [
  Check<Accepted<'status', [E, { operand: 'a' }]>>,
  Check<Accepted<'status', [E, { operand: '-x' }]>>,
  Check<Accepted<'status', [E, W, { operand: 'a' }]>>,
  Check<Refused<'status', [E, ['--'], { operand: 'a' }]>>,
  Check<Refused<'status', [{ operand: 'a' }, E, ['--'], { operand: 'b' }]>>,
  Check<Refused<'status', [E, ['-s']]>>,
  // A union element is refused when any member is refused, and kept when every member is accepted.
  Check<Refused<'status', [E, readonly ['--'] | { readonly operand: 'a' }]>>,
  Check<Accepted<'status', [E, { readonly operand: 'a' } | { readonly operand: 'b' }]>>,
  Check<
    Refused<'stash', [{ operand: 'push' }, E, { operand: 'x' }, readonly ['--'] | { operand: 'a' }]>
  >,
  Check<Refused<'status', [E, E, { operand: 'a' }]>>,
  Check<Accepted<'status', [['-h'], E, { operand: '-x' }]>>,
  Check<Accepted<'add', [E, W, { operand: 'a' }]>>,
  Check<Refused<'add', [E, ['--'], { operand: 'a' }]>>,
  Check<Accepted<'commit', [['-m', 'x'], E, { operand: 'a' }, W]>>,
  Check<Refused<'commit', [['-m', 'x'], E, { operand: 'a' }, ['--'], { operand: 'b' }]>>,
  Check<Refused<'restore', [E, ['--'], { operand: 'a' }]>>,
  Check<Accepted<'restore', [E, W, { operand: 'a' }]>>,
  Check<Accepted<'switch', [E, { operand: 'main' }]>>,
  Check<Refused<'switch', [E, ['--']]>>,
  Check<Refused<'merge', [E, ['--'], { operand: 'other' }]>>,
  Check<Refused<'rebase', [E, ['--'], { operand: 'main' }]>>,
  Check<Accepted<'fetch', [E, { operand: '-x' }]>>,
  Check<Refused<'fetch', [E, ['--'], { operand: 'origin' }]>>,
  Check<Accepted<'push', [E, W, { operand: 'main' }]>>,
  Check<Refused<'push', [E, ['--'], { operand: 'origin' }]>>,
  Check<Accepted<'clone', [E, { operand: 'url' }]>>,
  Check<Refused<'clone', [E, ['--'], { operand: 'url' }]>>,
  Check<Accepted<'checkout', [E, ['--'], { operand: 'a' }]>>,
  Check<Accepted<'checkout', [{ operand: 'HEAD' }, E, ['--'], { operand: 'a' }]>>,
  Check<Refused<'checkout', [E, W, { operand: 'a' }]>>,
  Check<Refused<'checkout', [E, { operand: 'x' }, ['--'], { operand: 'a' }, ['--']]>>,
  Check<Accepted<'reset', [E, ['--'], { operand: 'a' }]>>,
  Check<Accepted<'reset', [E, { operand: 'HEAD' }, ['--'], { operand: 'a' }]>>,
  Check<Accepted<'reset', [{ operand: 'HEAD' }, E, ['--'], { operand: 'a' }]>>,
  Check<Refused<'reset', [E, W, { operand: 'a' }]>>,
  Check<Refused<'reset', [E, { operand: 'HEAD' }, W, { operand: 'a' }]>>,
  Check<Refused<'reset', [E, { operand: 'HEAD' }, { operand: 'b' }, ['--'], { operand: 'a' }]>>,
  Check<Accepted<'reset', [E, { operand: 'HEAD' }, { operand: 'b' }, W, { operand: 'a' }]>>,
  Check<Accepted<'stash push', [E, ['--'], { operand: 'a' }]>>,
  Check<Refused<'stash push', [E, W, { operand: 'a' }]>>,
  Check<Refused<'stash push', [{ operand: 'a' }, E, ['--'], { operand: 'b' }]>>,
  Check<Accepted<'stash push', [{ operand: 'a' }, E, W, { operand: 'b' }]>>,
  Check<Refused<'stash', [{ operand: 'push' }, { operand: 'x' }, E, ['--'], { operand: 'a' }]>>,
  Check<Refused<'stash', [{ operand: 'push' }, E, W, { operand: 'a' }]>>,
  Check<Accepted<'stash', [{ operand: 'push' }, E, ['--'], { operand: 'a' }]>>,
  Check<Refused<'branch', [['--contains'], E, { operand: 'main' }]>>,
  Check<Refused<'branch', [['--contains'], E, ['--']]>>,
  Check<Refused<'status', [['--'], E]>>,
  Check<Refused<'pull', [E, { operand: '-x' }]>>,
  Check<Refused<'pull', [E, ['--'], { operand: 'origin' }]>>,
];
