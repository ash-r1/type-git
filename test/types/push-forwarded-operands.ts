// Hand-written literal checks for refspec words that git push forwards to per-remote children.
import type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';
type Check<T extends true> = T;
type Accepted<A extends readonly GitCommandArgument<'push'>[]> = [
  CheckedCommandArguments<'push', A>,
] extends [never]
  ? false
  : true;
export type PushForwardedOperandCases = readonly [
  Check<Accepted<[['--'], { operand: 'origin' }, { operand: 'main' }]>>,
  Check<Accepted<[{ operand: 'origin' }, ['--'], { operand: '-' }]>>,
  // A remote group runs one child push per remote without --, which would read these as options.
  Check<Accepted<[['--'], { operand: 'group' }, { operand: '--force' }]> extends false ? true : false>,
  Check<Accepted<[{ operand: 'origin' }, ['--'], { operand: '-x' }]> extends false ? true : false>,
  Check<
    Accepted<[['--'], { operand: '-h' }, { operand: '--porcelain' }]> extends false ? true : false
  >,
  // The repository word is not forwarded: each child receives a member remote's name.
  Check<Accepted<[['--dry-run'], ['--'], { operand: '-h' }, { operand: 'main' }]>>,
  // A preceding help exit leaves the forwarded word unreachable.
  Check<Accepted<[['-h'], ['--'], { operand: '--x' }]>>,
];
