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
];
