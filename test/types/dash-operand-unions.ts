// A union operand is refused when any member is a dash word that the literal would be refused for.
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

export type DashOperandUnionCases = readonly [
  // Forwarded operands (remote update runs git fetch with them).
  Check<Refused<'remote update', [['--'], { operand: 'origin' | '--upload-pack=x' }]>>,
  Check<Accepted<'remote update', [['--'], { operand: 'origin' | '-' }]>>,
  Check<Accepted<'remote update', [['--'], { operand: string }]>>,
  // An operand after config's leading "--".
  Check<Refused<'config', [['--'], { operand: 'a' | '-x' }]>>,
  // Rules that test for an option word among the operands.
  Check<Refused<'remote rename', [{ operand: 'o' }, { operand: 'x' | '-n' }]>>,
  Check<Refused<'lfs fetch', [['--'], { operand: 'origin' }, { operand: 'main' | '--all' }]>>,
  Check<Refused<'lfs fetch', [['--'], { operand: 'origin' }, { operand: `-${string}` }]>>,
  Check<Accepted<'lfs fetch', [['--'], { operand: 'origin' }, { operand: 'main' | '-' }]>>,
  Check<Accepted<'lfs fetch', [['--'], { operand: 'origin' }, { operand: string }]>>,
  Check<Refused<'lfs install', [{ operand: 'x' | '-x' }]>>,
  Check<Refused<'shortlog', [['--end-of-options'], { operand: 'HEAD' | '-x' }]>>,
  Check<Refused<'log', [['--end-of-options'], { operand: '~1' }, { operand: 'a' | '-p' }]>>,
  Check<Accepted<'log', [['--end-of-options'], { operand: '~1' }, { operand: 'a' }]>>,
];
