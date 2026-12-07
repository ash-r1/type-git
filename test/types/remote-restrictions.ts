// Literal checks for the remote type-git restrictions and argv-decided name rules.
import type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [
  CheckedCommandArguments<C, A>,
] extends [never]
  ? false
  : true;

export type RemoteRestrictionCases = readonly [
  Check<Accepted<'remote add', [['--'], { operand: '--upload-pack=x' }, { operand: 'u' }]> extends false ? true : false>,
  Check<Accepted<'remote add', [['--'], { operand: '-' }, { operand: 'u' }]> extends true ? true : false>,
  Check<Accepted<'remote rename', [{ operand: 'o' }, { operand: '-n' }]> extends false ? true : false>,
  Check<Accepted<'remote rename', [{ operand: 'o' }, { operand: 'a b' }]> extends false ? true : false>,
  Check<Accepted<'remote rename', [{ operand: 'a b' }, { operand: 'a b' }]> extends true ? true : false>,
  Check<Accepted<'remote update', [['--'], { operand: '--upload-pack=x' }]> extends false ? true : false>,
  Check<Accepted<'remote update', [['--'], { operand: '-' }]> extends true ? true : false>,
  Check<Accepted<'remote set-head', [['-d'], { operand: 'a/../b' }]> extends false ? true : false>,
  Check<Accepted<'remote set-head', [['-d'], { operand: 'a b' }]> extends true ? true : false>,
  Check<Accepted<'remote set-head', [['-a'], { operand: '.' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: '' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--push'], ['--delete'], { operand: 'o' }, { operand: '' }]> extends true ? true : false>,
  Check<Accepted<'remote add', [['-f'], ['-t', ''], { operand: 'n' }, { operand: 'u' }]> extends false ? true : false>,
  Check<Accepted<'remote add', [['-t', ''], { operand: 'n' }, { operand: 'u' }]> extends true ? true : false>,
  Check<Accepted<'remote', [{ operand: 'bogus' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: '.*' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: '^.*$' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: 'u' }]> extends true ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: 'x*' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: 'a?' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: '^a*b?' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: '.?$' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: '$' }]> extends false ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: '^$' }]> extends true ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: '^x*$' }]> extends true ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: 'x+' }]> extends true ? true : false>,
  Check<Accepted<'remote set-url', [['--delete'], { operand: 'o' }, { operand: 'x*y' }]> extends true ? true : false>,
  Check<Accepted<'remote set-url', [['--push'], ['--delete'], { operand: 'o' }, { operand: '.*' }]> extends true ? true : false>,
  Check<Accepted<'remote add', [['-f'], ['-t', 'a b*'], { operand: 'n' }, { operand: 'u' }]> extends false ? true : false>,
  Check<Accepted<'remote add', [['-f'], ['-t', 'a..*'], { operand: 'n' }, { operand: 'u' }]> extends false ? true : false>,
  Check<Accepted<'remote add', [['-f'], ['-t', '*.lock'], { operand: 'n' }, { operand: 'u' }]> extends false ? true : false>,
  Check<Accepted<'remote add', [['-f'], ['-t', 'topic/*'], { operand: 'n' }, { operand: 'u' }]> extends true ? true : false>,
  Check<Accepted<'remote add', [['-f'], ['-t', '*'], { operand: 'n' }, { operand: 'u' }]> extends true ? true : false>,
  // A known subcommand word, after the parent's -v, selects that subcommand's grammar.
  Check<Accepted<'remote', [{ operand: 'get-url' }, { operand: 'o' }]> extends true ? true : false>,
  Check<Accepted<'remote', [['-v'], { operand: 'show' }, { operand: 'o' }]> extends true ? true : false>,
  Check<Accepted<'remote', [['--no-verbose'], { operand: 'show' }, { operand: 'o' }]> extends true ? true : false>,
  Check<Accepted<'remote', [{ operand: 'add' }, { operand: 'a b' }, { operand: 'u' }]> extends false ? true : false>,
];
