import { describe, expect, it } from 'vitest';
import { solve } from './decision-diagram.js';
import { type Constraint, violations } from './model.js';

const evidence = { origin: 'git', reason: 'Search budget test', source: 'fixture' } as const;
const on = (key: string) => ({ key, test: 'active' }) as const;
const off = (key: string) => ({ key, test: 'inactive' }) as const;

/** Rules whose diagram is small but whose operands overlap on every z key. */
function overlapping(n: number): { rules: Constraint[]; domains: Record<string, unknown[]> } {
  const domains: Record<string, unknown[]> = {};
  for (let i = 0; i < n; i++) {
    domains[`x${i}`] = [false, true];
    domains[`z${i}`] = [false, true];
  }
  const equal = (round: number): Constraint[] =>
    Array.from({ length: n - 1 }, (_, i) => [
      {
        ...evidence,
        id: `eq${round}-${i}a`,
        kind: 'forbid',
        when: [on(`z${i}`), off(`z${i + 1}`)],
      },
      {
        ...evidence,
        id: `eq${round}-${i}b`,
        kind: 'forbid',
        when: [off(`z${i}`), on(`z${i + 1}`)],
      },
    ]).flat() as Constraint[];
  const rules: Constraint[] = [
    ...equal(0),
    { ...evidence, id: 'last', kind: 'forbid', when: [on('x0'), on(`z${n - 1}`)] },
    ...Array.from(
      { length: n },
      (_, i) =>
        ({
          ...evidence,
          id: `pair${i}`,
          kind: 'forbid',
          when: [on(`x${i}`), on(`z${i}`)],
        }) as Constraint,
    ),
    ...equal(1),
  ];
  return { rules, domains };
}

describe('rule counterexample search', () => {
  it('intersects overlapping operands once the depth-first search runs past its budget', () => {
    const { rules, domains } = overlapping(24);
    const started = Date.now();
    const result = solve(rules, domains);
    expect(Date.now() - started).toBeLessThan(30_000);
    for (const rule of rules) {
      const witness = result.counterexamples[rule.id];
      if (witness !== undefined) {
        expect(violations(rules, witness).map((violation) => violation.id)).toEqual([rule.id]);
      }
    }
  });
});
