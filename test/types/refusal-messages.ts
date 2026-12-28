// A refused strict argument list meets a parameter type that names the command and, when one of
// the command's final rules refuses it, that rule's reason, instead of `never`.
import type {
  CheckedCommandArguments,
  Explained,
  GitCommandName,
  RefusedCommandArguments,
} from '../../src/commands/types.js';

type Check<T extends true> = T;
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2
  ? true
  : false;
type Message<C extends GitCommandName, A extends readonly unknown[]> = Explained<
  C,
  A,
  CheckedCommandArguments<C, A>
>;
type M = readonly [readonly ['-m', 'x']];
type Conflict = readonly [readonly ['-m', 'x'], readonly ['-F', 'f']];

export type RefusalMessageCases = readonly [
  // An accepted list is unchanged.
  Check<Equal<Message<'commit', M>, CheckedCommandArguments<'commit', M>>>,
  Check<
    Equal<
      Message<'commit', Conflict>,
      RefusedCommandArguments<
        'commit',
        'Literal, reused, edited, and file messages are incompatible.'
      >
    >
  >,
  Check<
    Equal<
      Message<'push', readonly [readonly ['--all'], { readonly operand: 'origin' }, { readonly operand: 'main' }]>,
      RefusedCommandArguments<'push', 'Bulk pushes cannot specify explicit refspecs.'>
    >
  >,
  Check<
    Equal<
      Message<'restore', readonly []>,
      RefusedCommandArguments<'restore', 'Restore needs paths, a pathspec file, or patch mode.'>
    >
  >,
  // A refusal no final rule explains gets the general reason.
  Check<
    Equal<
      Message<'commit', readonly [readonly ['-m', 'x\0']]>,
      RefusedCommandArguments<
        'commit',
        'a word out of place, an option without its value, a NUL, or a value Git cannot parse'
      >
    >
  >,
  // An argument typed any stays refused.
  Check<Equal<Explained<'log', any, never>, never>>,
];
