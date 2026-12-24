// Constrained combines unguarded exclusive and forbid rules before expanding them. These fixtures
// compare the combined form with the rule-by-rule intersection it replaced, in both directions.
import type { Constraint } from '../../src/constraints/model.js';
import type { ConstraintRequirement, Constrained } from '../../src/constraints/types.js';

type RuleByRule<T, R extends readonly Constraint[]> = R extends readonly [
  infer H extends Constraint,
  ...infer Rest extends readonly Constraint[],
]
  ? ConstraintRequirement<T, H> & RuleByRule<T, Rest>
  : unknown;
type Equivalent<T, R extends readonly Constraint[]> = [Constrained<T, R>] extends [
  T & RuleByRule<T, R>,
]
  ? [T & RuleByRule<T, R>] extends [Constrained<T, R>]
    ? true
    : false
  : false;
type Check<T extends true> = T;

type E = { id: 'fixture'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts' };
type Ex<K extends readonly string[]> = E & { kind: 'exclusive'; keys: K };
type Fb<P extends readonly unknown[]> = E & { kind: 'forbid'; when: P };
type On<K extends string> = { key: K; test: 'active' };

type Opts = { a?: boolean; b?: boolean; c?: boolean; d?: boolean; e?: string; f?: string[] };

export type Cases = [
  // Overlapping exclusive groups, a key shared by two rules, and a separate group.
  Check<Equivalent<Opts, readonly [Ex<['a', 'b']>, Ex<['b', 'c']>, Ex<['d', 'e']>]>>,
  // A three-key group and a repeated rule.
  Check<Equivalent<Opts, readonly [Ex<['a', 'b', 'c']>, Ex<['a', 'b']>]>>,
  // Keys that the option type does not declare.
  Check<Equivalent<Opts, readonly [Ex<['a', 'missing']>, Ex<['b', 'c']>]>>,
  // Forbids sharing every predicate but the last, and a single-predicate forbid.
  Check<
    Equivalent<
      Opts,
      readonly [
        Fb<[On<'a'>, On<'b'>]>,
        Fb<[On<'a'>, On<'c'>]>,
        Fb<[On<'a'>, { key: 'f'; test: 'nonempty' }]>,
        Fb<[On<'d'>]>,
      ]
    >
  >,
  // Longer shared prefixes next to forbids with other prefixes, mixed with exclusive rules.
  Check<
    Equivalent<
      Opts,
      readonly [
        Fb<[On<'a'>, On<'b'>, On<'c'>]>,
        Fb<[On<'a'>, On<'b'>, On<'d'>]>,
        Fb<[On<'b'>, On<'e'>]>,
        Ex<['c', 'e']>,
      ]
    >
  >,
];
