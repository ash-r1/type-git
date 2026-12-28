// A union of argument lists is checked one list at a time, as strict command() reads it: every list
// must be accepted on its own. git stash dispatches on its first word, and a list that named a
// subcommand ('list', 'show', ...) used to accept the whole union, so a union with a list that Git
// refuses on its own compiled: `git stash -k -S tracked` ("subcommand wasn't specified; 'push' can't
// be assumed due to unexpected token 'tracked'") and `git stash show --color=` (an empty color).
import type { CheckedCommandArguments, GitCommandName } from '../../src/commands/types.js';

type Check<T extends true> = T;
/** The union is accepted only when the argument type itself fits, as `command()` requires. */
type Accepted<C extends GitCommandName, A extends readonly unknown[]> = [A] extends [
  CheckedCommandArguments<C, A>,
]
  ? true
  : false;
type Refused<C extends GitCommandName, A extends readonly unknown[]> =
  Accepted<C, A> extends false ? true : false;

type KeepStaged = readonly [readonly ['-k'], readonly ['-S'], { readonly operand: 'tracked' }];
type ShowEmptyColor = readonly [{ readonly operand: 'show' }, readonly ['--color', '']];

export type StashUnionCases = readonly [
  Check<Refused<'stash', KeepStaged>>,
  Check<Refused<'stash', ShowEmptyColor>>,
  Check<Refused<'stash', readonly [{ readonly operand: 'list' }] | KeepStaged>>,
  Check<Refused<'stash', readonly [{ readonly operand: 'show' }] | KeepStaged>>,
  Check<Refused<'stash', readonly [{ readonly operand: 'show' }, readonly ['-h']] | KeepStaged>>,
  Check<Refused<'stash', readonly [{ readonly operand: 'list' }] | ShowEmptyColor>>,
  Check<
    Refused<
      'stash',
      readonly [{ readonly operand: 'show' }, { readonly operand: 'stash@{1}' }] | ShowEmptyColor
    >
  >,
  Check<Refused<'stash', readonly [readonly ['-k']] | ShowEmptyColor>>,
  // Lists that are each accepted keep the union accepted.
  Check<Accepted<'stash', readonly [{ readonly operand: 'list' }] | readonly [readonly ['-k']]>>,
  Check<
    Accepted<
      'stash',
      readonly [{ readonly operand: 'show' }, readonly ['--stat']] | readonly [readonly ['-S']]
    >
  >,
  Check<
    Accepted<
      'stash',
      readonly [readonly ['-k']] | readonly [readonly ['-S']] | readonly [{ readonly operand: 'list' }]
    >
  >,
];
