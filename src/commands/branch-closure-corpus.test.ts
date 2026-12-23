import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

type Part = typeof import('../../test/fixtures/branch-closure-corpus/part-01.json');
type Row = Part['cases'][number];

/** The corpus is split into parts (scripts/branch-closure-corpus.mjs); read them in order. */
const corpus: { cases: Row[] } = {
  cases: readdirSync(new URL('../../test/fixtures/branch-closure-corpus/', import.meta.url))
    .filter((name) => name.endsWith('.json'))
    .sort()
    .flatMap((name) => readJsonFixture<Part>(`branch-closure-corpus/${name}`).cases as Row[]),
};

/** Whether the strict API accepts a corpus row, checking the serialized argv when it does. */
function accepts(row: Row): boolean {
  try {
    expect(commandArguments('branch', row.tokens as never, true)).toEqual(row.argv);
    return true;
  } catch (error) {
    if (error instanceof GitArgumentError) {
      return false;
    }
    throw error;
  }
}

describe('branch completion closure corpus', () => {
  it('matches every independent baseline Git outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    // Every part but the last holds 1,000 cases, so a missing part shows up as a short corpus.
    expect(corpus.cases.length).toBeGreaterThan(10_000);
    for (const row of corpus.cases) {
      const accepted = accepts(row);
      // Refusals that depend on which branches exist are left to native Git.
      const expected = row.valid || row.state;
      if (accepted !== expected) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, wrapper=${accepted}, ${row.diagnostic}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });
});
