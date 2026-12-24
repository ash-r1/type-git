// A repeatable flag that its negation reset holds an empty list, which the active and inactive
// predicates read as unset, as Git reads a count of 0 (src/constraints/model.ts matches()).
import type { Constrained } from '../../src/constraints/types.js';

type Check<T extends true> = T;
type Rule = readonly [
  {
    id: 'fixture';
    origin: 'git';
    reason: 'Reset count fixture';
    source: 'src/constraints/model.ts';
    kind: 'forbid';
    when: readonly [{ key: 'verbose'; test: 'active' }, { key: 'patch'; test: 'inactive' }];
  },
];
type Accepted<T> = [T] extends [Constrained<T, Rule>] ? true : false;

export type ResetCountCases = readonly [
  Check<Accepted<{ verbose: readonly [true]; patch: undefined }> extends false ? true : false>,
  Check<Accepted<{ verbose: readonly []; patch: undefined }>>,
  Check<Accepted<{ verbose: never[]; patch: undefined }>>,
  Check<Accepted<{ verbose: readonly [true]; patch: readonly [true] }>>,
  Check<Accepted<{ verbose: readonly [true]; patch: readonly [] }> extends false ? true : false>,
  Check<Accepted<{ verbose: readonly [true]; patch: never[] }> extends false ? true : false>,
];
