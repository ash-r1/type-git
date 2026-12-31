import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { logConstraints } from '../src/constraints/commands/log.ts';
import { referencedKeys } from '../src/constraints/model.ts';
import { declarationRules } from './declaration-rules.mjs';

const evidence = { origin: 'git', reason: 'r', source: 's' };
const rules = [
  { ...evidence, id: 'follow-paths', kind: 'arity', key: 'paths', min: 1, max: 1, when: { key: 'follow', test: 'active' } },
  { ...evidence, id: 'a-b', kind: 'exclusive', keys: ['a', 'b'] },
  { ...evidence, id: 'a-needs-paths', kind: 'requires', when: { key: 'a', test: 'active' }, required: [{ key: 'paths', test: 'active' }] },
  { ...evidence, id: 'gone', kind: 'unsupported', keys: ['old'], removed: true },
];
const ids = (list) => list.map((rule) => rule.id);
const apply = (keys, dropped = []) =>
  declarationRules(rules, { name: 'T', keys: new Set(keys), dropped: new Set(dropped), referencedKeys });

describe('declarationRules', () => {
  it('keeps every rule of a type that declares all their keys', () => {
    expect(ids(apply(['follow', 'paths', 'a', 'b']))).toEqual(['follow-paths', 'a-b', 'a-needs-paths', 'gone']);
  });

  it('leaves out a rule whose condition names a key the type drops with Omit', () => {
    // Dropping follow and paths: follow-paths can never fire, even though it names paths too.
    expect(() => apply(['a', 'b'], ['follow', 'paths'])).toThrow('a-needs-paths: unknown T key paths');
    const kept = declarationRules(rules.filter((rule) => rule.id !== 'a-needs-paths'), {
      name: 'T',
      keys: new Set(['a', 'b']),
      dropped: new Set(['follow', 'paths']),
      referencedKeys,
    });
    expect(ids(kept)).toEqual(['a-b', 'gone']);
  });

  it('still refuses a rule that fires on a declared key but names a dropped one', () => {
    // a-needs-paths fires on a, which the type keeps, so dropping paths is a schema error.
    expect(() => apply(['follow', 'a', 'b'], ['paths'])).toThrow('unknown T key paths');
  });

  it('refuses an undeclared key that no Omit drops', () => {
    expect(() => apply(['follow', 'paths', 'a'])).toThrow('a-b: unknown T key b');
  });

  it('refuses a removed key the type still declares', () => {
    expect(() => apply(['follow', 'paths', 'a', 'b', 'old'])).toThrow(
      'gone: removed T key old is still declared',
    );
  });

  it('reads a condition given as a list of predicates', () => {
    const forbid = { ...evidence, id: 'f', kind: 'forbid', when: [{ key: 'x', test: 'active' }, { key: 'y', test: 'active' }] };
    const list = declarationRules([forbid], { name: 'T', keys: new Set(['x']), dropped: new Set(['y']), referencedKeys });
    expect(list).toEqual([]);
  });

  it('gives logLineRange the log rules except follow-paths, which needs the dropped follow', () => {
    const dropped = new Set(['all', 'paths', 'branches', 'tags', 'remotes', 'glob', 'exclude', 'follow']);
    // The keys the log rules name, less the removed ones and those LogLineRangeOpts drops.
    const keys = new Set(
      logConstraints
        .filter((rule) => !(rule.kind === 'unsupported' && rule.removed))
        .flatMap((rule) => referencedKeys(rule))
        .filter((key) => !dropped.has(key)),
    );
    const list = declarationRules(logConstraints, { name: 'LogLineRangeOpts', keys, dropped, referencedKeys });
    expect(ids(list)).toEqual(ids(logConstraints).filter((id) => id !== 'log.follow-paths'));
    // The generated exploration agrees: no follow-paths witness for LogLineRangeOpts.
    const exploration = JSON.parse(
      readFileSync(new URL('../docs/design/constraint-exploration.json', import.meta.url), 'utf8'),
    );
    const witnesses = (type) =>
      Object.keys(exploration.find((entry) => entry.type === type).isolatedRuleWitnesses);
    expect(witnesses('LogOpts')).toContain('log.follow-paths');
    expect(witnesses('LogLineRangeOpts')).not.toContain('log.follow-paths');
  });
});
