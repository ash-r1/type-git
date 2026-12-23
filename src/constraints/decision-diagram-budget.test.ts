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

/** Rules violated alone by some assignment, found by enumerating every assignment. */
function violatedAlone(rules: Constraint[], domains: Record<string, unknown[]>): Set<string> {
  const keys = Object.keys(domains);
  const found = new Set<string>();
  for (let bits = 0; bits < 2 ** keys.length; bits++) {
    const input = Object.fromEntries(keys.map((key, i) => [key, Boolean(bits & (2 ** i))]));
    const ids = violations(rules, input).map((violation) => violation.id);
    if (ids.length === 1) {
      found.add(ids[0]!);
    }
  }
  return found;
}

describe('rule counterexample search', () => {
  it('finds a counterexample exactly for the rules some assignment violates alone', () => {
    const { rules, domains } = overlapping(5);
    const result = solve(rules, domains);
    const defined = rules
      .filter((rule) => result.counterexamples[rule.id] !== undefined)
      .map((rule) => rule.id);
    expect(new Set(defined)).toEqual(violatedAlone(rules, domains));
    expect(defined).toEqual(['pair1', 'pair2', 'pair3', 'pair4']);
  });

  it('intersects overlapping operands once the depth-first search runs past its budget', () => {
    // Without the budget this shape took minutes from 17 key pairs and doubles per pair.
    const n = 10;
    const { rules, domains } = overlapping(n);
    const searched = solve(rules, domains);
    // A budget of 64 steps makes most rules fall back to the intersection.
    const intersected = solve(rules, domains, 64);
    expect(intersected.counterexamples).toEqual(searched.counterexamples);
    expect(intersected.size).toBe(searched.size);
    const defined = rules.filter((rule) => intersected.counterexamples[rule.id] !== undefined);
    expect(defined.map((rule) => rule.id)).toEqual(
      Array.from({ length: n - 1 }, (_, i) => `pair${i + 1}`),
    );
    for (const rule of defined) {
      expect(
        violations(rules, intersected.counterexamples[rule.id]!).map((violation) => violation.id),
      ).toEqual([rule.id]);
    }
  });

  it('bounds the search for a large overlapping model', () => {
    const { rules, domains } = overlapping(24);
    const result = solve(rules, domains);
    expect(result.counterexamples.pair23).toBeDefined();
    expect(result.counterexamples.last).toBeUndefined();
  });
});
