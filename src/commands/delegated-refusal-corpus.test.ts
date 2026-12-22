import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { commandArguments } from './build.js';

const FIXTURE = 'test/fixtures/delegated-refusal-corpus.json';
const corpus = readJsonFixture<typeof import('../../test/fixtures/delegated-refusal-corpus.json')>(
  'delegated-refusal-corpus.json',
);
type Obligation = { id: string; disposition: string; evidence?: string[] };
const audit = JSON.parse(
  readFileSync(new URL('../../spec/command-audit.json', import.meta.url), 'utf8'),
) as { commands: Record<string, { closure?: { obligations: Obligation[] } }> };

describe('delegated refusal witnesses', () => {
  it('back delegated obligations that cite them', () => {
    const cited = new Set<string>();
    for (const row of corpus.cases) {
      const [scope, id] = row.obligation.split('#') as [string, string];
      const obligation = audit.commands[scope]?.closure?.obligations.find((o) => o.id === id);
      expect(obligation?.disposition, row.obligation).toBe('delegated');
      expect(obligation?.evidence, row.obligation).toContain(FIXTURE);
      cited.add(row.obligation);
    }
    // Every obligation that cites the corpus has a witness in it.
    for (const [scope, command] of Object.entries(audit.commands)) {
      for (const obligation of command.closure?.obligations ?? []) {
        if (obligation.evidence?.includes(FIXTURE)) {
          expect(cited, `${scope}#${obligation.id}`).toContain(`${scope}#${obligation.id}`);
        }
      }
    }
  });

  it('are accepted by the strict API with the argv that reached Git', () => {
    for (const row of corpus.cases) {
      expect(commandArguments(row.command as never, row.tokens as never, true), row.note).toEqual(
        row.argv,
      );
    }
  });

  it('reach different outcomes for the same argv in different states', () => {
    for (const row of corpus.cases) {
      const outcomes = new Set(
        row.outcomes.map((outcome) =>
          JSON.stringify([
            outcome.status,
            outcome.diagnostic,
            'observed' in outcome ? outcome.observed : null,
          ]),
        ),
      );
      expect(outcomes.size, JSON.stringify(row.argv)).toBeGreaterThan(1);
    }
  });
});
