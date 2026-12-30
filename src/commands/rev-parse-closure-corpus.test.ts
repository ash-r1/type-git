import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/rev-parse-closure-corpus.json')>(
  'rev-parse-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments('rev-parse', tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('rev-parse completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases.filter(
      (candidate) => !('delegated' in candidate || 'restricted' in candidate),
    )) {
      const result = accepts(row.tokens, row.argv);
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('refuses --verify and --short after a revision (a type-git restriction)', () => {
    const rows = corpus.cases.filter((candidate) => 'restricted' in candidate);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(accepts(row.tokens, row.argv), JSON.stringify(row.argv)).not.toBe(true);
    }
  });

  it('leaves object resolution, the object format, the file system and the refs to Git', () => {
    const rows = corpus.cases.filter(
      (candidate) => 'delegated' in candidate && !('restricted' in candidate),
    );
    expect(new Set(rows.map((row) => row.delegated))).toEqual(
      new Set(['revisions', 'object-format', 'filesystem', 'shorthand', 'refs']),
    );
    // An argv-decided refusal that the failed resolution masks is still the builder's to report.
    for (const row of rows.filter((candidate) => 'masked' in candidate)) {
      expect(accepts(row.tokens, row.argv), JSON.stringify(row.argv)).not.toBe(true);
    }
    const refused = rows
      .filter((row) => !('masked' in row))
      .filter((row) => accepts(row.tokens, row.argv) !== true);
    expect(
      refused.map(
        (row) => `${JSON.stringify(row.argv)} ${row.delegated} ${accepts(row.tokens, row.argv)}`,
      ),
    ).toEqual([]);
  });
});
