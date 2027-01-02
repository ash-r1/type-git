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
  // A word Git refuses as soon as it reads it is named, with what the option takes.
  Check<
    Equal<
      Message<'cherry-pick', readonly [readonly ['-m', '0'], { readonly operand: 'feature' }]>,
      RefusedCommandArguments<
        'cherry-pick',
        'the value "0" of -m is not accepted (it takes a whole number from 1 to 2147483647)'
      >
    >
  >,
  // A number literal is named as its string is.
  Check<
    Equal<
      Message<'cherry-pick', readonly [readonly ['-m', 0], { readonly operand: 'feature' }]>,
      RefusedCommandArguments<
        'cherry-pick',
        'the value "0" of -m is not accepted (it takes a whole number from 1 to 2147483647)'
      >
    >
  >,
  Check<
    Equal<
      Message<'cherry-pick', readonly [readonly ['--empty', 'bad'], { readonly operand: 'feature' }]>,
      RefusedCommandArguments<
        'cherry-pick',
        'the value "bad" of --empty is not accepted (it takes one of: stop, drop, keep)'
      >
    >
  >,
  Check<
    Equal<
      Message<'tag', readonly [readonly ['-l'], readonly ['--contains'], { readonly operand: 'HEAD' }]>,
      RefusedCommandArguments<
        'tag',
        '--contains takes the next word as its value; give the value in the same tuple, as in ["--contains", "HEAD"]'
      >
    >
  >,
  Check<
    Equal<
      Message<'tag', readonly [readonly ['-d'], readonly ['-l']]>,
      RefusedCommandArguments<'tag', '-l and -d select different modes; give only one of them'>
    >
  >,
  // A command that dispatches subcommands explains the words it parses itself.
  Check<
    Equal<
      Message<'config', readonly [readonly ['--get'], readonly ['--list']]>,
      RefusedCommandArguments<
        'config',
        '--list and --get select different modes; give only one of them'
      >
    >
  >,
  Check<
    Equal<
      Message<'config', readonly [readonly ['--get']]>,
      RefusedCommandArguments<'config', '--get takes 1 or 2 operands: <name> [<value-pattern>].'>
    >
  >,
  Check<
    Equal<
      Message<'config', readonly [readonly ['-l'], { readonly operand: 'user.name' }]>,
      RefusedCommandArguments<'config', '--list takes no operands.'>
    >
  >,
  // An option after --end-of-options is an operand word to Git.
  Check<
    Equal<
      Message<'add', readonly [readonly ['--end-of-options'], readonly ['--force']]>,
      RefusedCommandArguments<
        'add',
        'options cannot follow --end-of-options; Git reads --force as an operand word there'
      >
    >
  >,
  // Also after a -- that log reads as its separator: the option is named, not the --.
  Check<
    Equal<
      Message<
        'log',
        readonly [
          readonly ['--end-of-options'],
          { readonly operand: 'main' },
          readonly ['--'],
          readonly ['--stat'],
        ]
      >,
      RefusedCommandArguments<
        'log',
        'options cannot follow --end-of-options; Git reads --stat as an operand word there'
      >
    >
  >,
  // A subcommand word hands the words to the subcommand: the general reason.
  Check<
    Equal<
      Message<'config', readonly [{ readonly operand: 'get' }]>,
      RefusedCommandArguments<
        'config',
        'a word out of place, an option without its value, a NUL, or a value Git cannot parse'
      >
    >
  >,
  // A value typed string or number is left to the runtime check, as before.
  Check<
    Equal<
      Message<'cherry-pick', readonly [readonly ['-m', number], { readonly operand: 'feature' }]>,
      CheckedCommandArguments<
        'cherry-pick',
        readonly [readonly ['-m', number], { readonly operand: 'feature' }]
      >
    >
  >,
  Check<
    Equal<
      Message<'cherry-pick', readonly [readonly ['-m', string], { readonly operand: 'feature' }]>,
      CheckedCommandArguments<
        'cherry-pick',
        readonly [readonly ['-m', string], { readonly operand: 'feature' }]
      >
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
