import { describe, expect, it } from 'vitest';
import { CLONE_DOMAINS } from './clone-domains.js';
import { COMMAND_CONSTRAINTS } from './commands.js';
import { assignments, components, explore } from './explore.js';
import { type Constraint, violations } from './model.js';

const evidence = { origin: 'git', reason: 'Test constraint', source: 'fixture' } as const;

describe('finite constraint exploration', () => {
  it('checks list scalars with the selected native context after evaluating the list guard', () => {
    const rule: Constraint = {
      ...evidence,
      id: 'numbers',
      kind: 'eachScalar',
      key: 'items',
      parser: { kind: 'integer', signed: false, bits: 32 },
      guard: [{ key: 'items', test: 'lengthEquals', value: 2 }],
    };
    expect(violations([rule], { items: ['08', '1'] }, { integerProfile: 'decimal-cast' })).toEqual(
      [],
    );
    expect(violations([rule], { items: ['08', '1'] }, { integerProfile: 'bounded' })).toHaveLength(
      1,
    );
    expect(violations([rule], { items: ['1', 'invalid'] })).toHaveLength(1);
    expect(violations([rule], { items: ['1', undefined] })).toHaveLength(1);
    expect(violations([rule], { items: ['invalid'] })).toEqual([]);
    expect(violations([{ ...rule, guard: [] }], { items: 'invalid' })).toHaveLength(1);
  });

  it('counts the words that do not end with a suffix', () => {
    const rule: Constraint = {
      ...evidence,
      id: 'two-revisions',
      kind: 'forbid',
      when: [{ key: 'words', test: 'countWithoutSuffix', suffix: '^@', atLeast: 2 }],
    };
    expect(violations([rule], { words: ['a', 'b'] })).toHaveLength(1);
    expect(violations([rule], { words: ['a', 'b^@', 'c'] })).toHaveLength(1);
    expect(violations([rule], { words: ['a', 'b^@'] })).toEqual([]);
    expect(violations([rule], { words: ['a^@', 'b^@'] })).toEqual([]);
    // The suffix alone is a word of its own ("^@" is ^HEAD), so it counts.
    expect(violations([rule], { words: ['a', '^@'] })).toHaveLength(1);
    expect(violations([rule], { words: ['^@', 'b^@'] })).toEqual([]);
    const one: Constraint = {
      ...evidence,
      id: 'one-revision',
      kind: 'forbid',
      when: [{ key: 'words', test: 'countWithoutSuffix', suffix: '^@', atLeast: 1 }],
    };
    expect(violations([one], { words: ['^@'] })).toHaveLength(1);
    expect(violations([one], { words: ['x^@'] })).toEqual([]);
    expect(violations([rule], { words: ['a'] })).toEqual([]);
    expect(violations([rule], { words: 'ab' })).toEqual([]);
    expect(violations([rule], {})).toEqual([]);
  });

  it('checks that no operand follows an odd number of flag words', () => {
    const rule: Constraint = {
      ...evidence,
      id: 'interesting-words',
      kind: 'forbid',
      when: [{ key: 'tokens', test: 'noOperandAfterOddFlag', flag: '--not' }],
    };
    expect(violations([rule], { tokens: [] })).toHaveLength(1);
    expect(violations([rule], { tokens: [{ operand: 'a' }, ['--not']] })).toHaveLength(1);
    expect(violations([rule], { tokens: [['--not'], ['--not'], { operand: 'a' }] })).toHaveLength(
      1,
    );
    expect(violations([rule], { tokens: [['--not'], { operand: 'a' }] })).toEqual([]);
    // A first pass can drop "--", so a later --not word still flips.
    expect(violations([rule], { tokens: [['--not'], ['--'], { operand: 'a' }] })).toEqual([]);
    expect(
      violations([rule], {
        tokens: [{ operand: 'a' }, ['--'], { operand: '--not' }, { operand: 'b' }],
      }),
    ).toEqual([]);
    expect(
      violations([rule], { tokens: [{ operand: 'a' }, ['--'], { operand: '--not' }] }),
    ).toHaveLength(1);
    expect(violations([rule], { tokens: ['a'] })).toEqual([]);
    expect(violations([rule], { tokens: 'a' })).toEqual([]);
  });

  it('treats a repeatable flag reset by its negation (an empty list) as inactive', () => {
    const rule: Constraint = {
      ...evidence,
      id: 'verbose-needs-patch',
      kind: 'forbid',
      when: [
        { key: 'verbose', test: 'active' },
        { key: 'patch', test: 'inactive' },
      ],
    };
    expect(violations([rule], { verbose: [true] })).toHaveLength(1);
    expect(violations([rule], { verbose: [] })).toEqual([]);
    expect(violations([rule], { verbose: [true], patch: [] })).toHaveLength(1);
    expect(violations([rule], { verbose: [true], patch: [true] })).toEqual([]);
  });

  it('reads an empty refspec list as no refspec in the light push and fetch rules', () => {
    const ids = (rules: readonly Constraint[], options: Record<string, unknown>) =>
      violations(rules, options).map((violation) => violation.id);
    expect(ids(COMMAND_CONSTRAINTS.push, { deleteRefs: true, refspec: [] })).toContain(
      'push.delete-refs',
    );
    expect(ids(COMMAND_CONSTRAINTS.push, { all: true, refspec: [] })).toEqual([]);
    expect(ids(COMMAND_CONSTRAINTS.push, { mirror: true, refspec: [] })).toEqual([]);
    expect(ids(COMMAND_CONSTRAINTS.fetch, { all: true, refspec: [] })).not.toContain(
      'fetch.all-refspec',
    );
  });

  it('checks that no word starts with a prefix or holds an infix', () => {
    const rule: Constraint = {
      ...evidence,
      id: 'positive-words',
      kind: 'forbid',
      when: [{ key: 'words', test: 'noneMarked', prefixes: ['^'], infixes: ['..', '^!'] }],
    };
    expect(violations([rule], { words: [] })).toHaveLength(1);
    expect(violations([rule], { words: ['a', 'b^@'] })).toHaveLength(1);
    expect(violations([rule], { words: ['a', '^b'] })).toEqual([]);
    expect(violations([rule], { words: ['a..b'] })).toEqual([]);
    expect(violations([rule], { words: ['a^!'] })).toEqual([]);
    expect(violations([rule], { words: [1] })).toEqual([]);
    expect(violations([rule], { words: 'a' })).toEqual([]);
    expect(violations([rule], {})).toEqual([]);
  });

  it('checks all delegated option values while preserving early-help precedence', () => {
    const rule: Constraint = {
      ...evidence,
      id: 'patterns',
      kind: 'required',
      required: [{ key: 'tokens', test: 'optionValuesNonempty', value: '-S' }],
      guard: [{ key: 'help', test: 'inactive' }],
    };
    for (const tokens of [
      [['-S']],
      [['-S', undefined]],
      [['-S', '']],
      [
        ['-S', ''],
        ['-S', 'later'],
      ],
    ]) {
      expect(violations([rule], { tokens, help: false }).map((item) => item.id)).toEqual([
        'patterns',
      ]);
      expect(violations([rule], { tokens, help: true })).toEqual([]);
    }
    for (const tokens of [[], [['-S', '--tool-help']], [{ operand: '' }], [['-G', '']]]) {
      expect(violations([rule], { tokens, help: false })).toEqual([]);
    }
  });
  it('decomposes the solution space without losing higher-order or independent interactions', () => {
    const rules: Constraint[] = [
      {
        ...evidence,
        id: 'requires',
        kind: 'requires',
        when: { key: 'a', test: 'active' },
        required: [
          { key: 'b', test: 'active' },
          { key: 'c', test: 'active' },
        ],
      },
      { ...evidence, id: 'exclusive', kind: 'exclusive', keys: ['d', 'e'] },
    ];
    const domain = [undefined, false, true];
    const domains = { a: domain, b: domain, c: domain, d: domain, e: domain };
    const monolithic = [...assignments(domains)].filter((o) => violations(rules, o).length === 0);
    const partitioned = explore(rules, domains);
    const combined = partitioned.reduce<Record<string, unknown>[]>(
      (acc, group) =>
        acc.flatMap((base) =>
          group.cases
            .filter((c) => c.violations.length === 0)
            .map((c) => ({ ...base, ...c.options })),
        ),
      [{}],
    );
    const canonical = (values: readonly Record<string, unknown>[]) =>
      values.map((v) => JSON.stringify(Object.fromEntries(Object.entries(v).sort()))).sort();
    expect(canonical(combined)).toEqual(canonical(monolithic));
    expect(monolithic).toHaveLength(152);
    expect(components(rules, domains)).toEqual([
      ['a', 'b', 'c'],
      ['d', 'e'],
    ]);
    expect(explore(rules, { e: domain, c: domain, a: domain, d: domain, b: domain })).toEqual(
      partitioned,
    );
  });

  it('finds an unsatisfiable component and reports stable rule identifiers', () => {
    const rules: Constraint[] = [
      { ...evidence, id: 'must-be-true', kind: 'value', key: 'a', allowed: [true] },
      { ...evidence, id: 'must-be-false', kind: 'value', key: 'a', allowed: [false] },
    ];
    const result = explore(rules, { a: [false, true] })[0]!;
    expect(result.cases.every((c) => c.violations.length > 0)).toBe(true);
    expect(result.cases.map((c) => c.violations)).toEqual([['must-be-true'], ['must-be-false']]);
  });

  it('fails explicitly when a domain is omitted or empty', () => {
    expect(() => explore(COMMAND_CONSTRAINTS.clone, {})).toThrow('Missing domain');
    expect(() => [...assignments({ a: [] })]).toThrow('Empty domain');
    expect(() => explore([{ ...evidence, id: 'empty', kind: 'forbid', when: [] }], {})).toThrow(
      'must reference',
    );
  });

  it('preserves omitted, false, zero, and present values as different semantic states', () => {
    expect(violations(COMMAND_CONSTRAINTS.clone, { alsoFilterSubmodules: false })).toEqual([]);
    expect(
      violations(COMMAND_CONSTRAINTS.clone, {
        alsoFilterSubmodules: true,
        filter: 'blob:none',
        recurseSubmodules: false,
      }).map((r) => r.id),
    ).toEqual(['clone.submodule-filter']);
    expect(violations(COMMAND_CONSTRAINTS.fetch, { depth: 1, deepen: 0 })).toEqual([]);
    expect(violations(COMMAND_CONSTRAINTS.fetch, { depth: 1, deepen: 1 }).map((r) => r.id)).toEqual(
      ['fetch.deepen-depth'],
    );
    expect(
      violations(COMMAND_CONSTRAINTS.revert, { abort: true, rerereAutoupdate: false }).map(
        (r) => r.id,
      ),
    ).toEqual(['revert.abort-options']);
    expect(
      violations(COMMAND_CONSTRAINTS.merge, { squash: true, ff: false }).map((r) => r.id),
    ).toEqual(['merge.squash-no-ff-false']);
    expect(violations(COMMAND_CONSTRAINTS.clone, { jobs: 0 })).toEqual([]);
  });

  it('requires unique, documented constraints and makes every clone rule observable', () => {
    const all = Object.values(COMMAND_CONSTRAINTS).flat();
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
    for (const rule of all) {
      expect(rule.reason.length).toBeGreaterThan(20);
      expect(rule.source).toMatch(/^(https:\/\/github.com\/.*\/blob\/v|docs\/design\/)/);
    }
    const groups = explore(COMMAND_CONSTRAINTS.clone, CLONE_DOMAINS);
    for (const rule of COMMAND_CONSTRAINTS.clone) {
      // A witness that violates ONLY this rule detects redundant/masked constraints.
      expect(
        groups.some((g) =>
          g.cases.some((c) => c.violations.length === 1 && c.violations[0] === rule.id),
        ),
        rule.id,
      ).toBe(true);
    }
  });
});
