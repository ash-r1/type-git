// The repeated predicate rejects a known repeated literal and accepts broad or distinct names.
import type { CheckedCommandArguments } from '../../src/commands/types.js';
type Check<T extends true> = T;
type Accepted<A extends readonly unknown[]> = [CheckedCommandArguments<'tag', A>] extends [never]
  ? false
  : true;
export type TagDeleteRepeatedCases = readonly [
  Check<Accepted<[['-d'], { operand: 'v1' }, { operand: 'v1' }]> extends false ? true : false>,
  Check<Accepted<[['-d'], { operand: 'v1' }, { operand: 'v2' }, { operand: 'v1' }]> extends false ? true : false>,
  Check<Accepted<[['-d'], { operand: 'v1' }, { operand: 'v2' }]> extends true ? true : false>,
  Check<Accepted<[['-d'], { operand: string }, { operand: string }]> extends true ? true : false>,
  Check<Accepted<[['-v'], { operand: 'v1' }, { operand: 'v1' }]> extends true ? true : false>,
];
