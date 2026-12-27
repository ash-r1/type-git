// Hand-written literal checks for a dash-prefixed operand after a leading -- in legacy git config.
import type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';
type Check<T extends true> = T;
type Accepted<A extends readonly GitCommandArgument<'config'>[]> = [
  CheckedCommandArguments<'config', A>,
] extends [never]
  ? false
  : true;
export type ConfigLeadingSeparatorCases = readonly [
  // Git drops a leading -- and reads these words as options (git config -- -l lists).
  Check<Accepted<[['--'], { operand: '-l' }]> extends false ? true : false>,
  Check<Accepted<[['--'], { operand: '--get' }, { operand: 'a.k' }]> extends false ? true : false>,
  Check<Accepted<[['--'], { operand: '--' }, { operand: 'a.k' }]> extends false ? true : false>,
  // A lone dash is an operand, and parsing stops at the first operand that is not an option.
  // As a key it has no section, which Git refuses ("key does not contain a section: -").
  Check<Accepted<[['--'], { operand: '-' }]> extends false ? true : false>,
  Check<Accepted<[['--'], { operand: 'a.k' }, { operand: '-l' }]>>,
  // After an option, -- ends the options as usual.
  Check<Accepted<[['--get'], ['--'], { operand: '-x.k' }]>>,
  Check<Accepted<[['--global'], ['--'], { operand: 'a.k' }, { operand: '-v' }]>>,
  // Non-literal operands stay accepted by the type; the runtime check refuses dash prefixes.
  Check<Accepted<[['--'], { operand: string }]>>,
];
