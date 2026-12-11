import type { CheckedCommandArguments } from '../../src/commands/types.js';

type Check<T extends true> = T;
type Accepted<A extends readonly unknown[]> = [
  CheckedCommandArguments<'submodule add', A>,
] extends [never]
  ? false
  : true;

declare const dir: string;
const templated = `${dir}/repo` as const;

export type SubmoduleAddRepositoryCases = readonly [
  Check<Accepted<[{ operand: '../up' }]>>,
  Check<Accepted<[{ operand: 'host:up' }]>>,
  Check<Accepted<[{ operand: '/srv/up' }]>>,
  Check<Accepted<[{ operand: 'up' }]> extends false ? true : false>,
  // A template with a hole is only known at runtime, where the builder checks it.
  Check<Accepted<[{ operand: typeof templated }]>>,
  Check<Accepted<[{ operand: string }]>>,
];
