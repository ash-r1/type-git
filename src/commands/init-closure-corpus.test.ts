import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/init-closure-corpus.json')>(
  'init-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments('init', tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('init completion closure corpus', () => {
  it('matches every Git 2.55.0 outcome in a new directory and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases.filter((candidate) => candidate.state === 'empty')) {
      const result = accepts(row.tokens, row.argv);
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('refuses an initial branch name that Git only ignores when it reinitializes', () => {
    const rows = corpus.cases.filter((candidate) => candidate.state === 'existing');
    const ignored = rows.filter((row) => 'ignoredInitialBranch' in row);
    expect(ignored.length).toBeGreaterThan(0);
    for (const row of rows) {
      const fresh = corpus.cases.find(
        (candidate) =>
          candidate.state === 'empty' &&
          JSON.stringify(candidate.tokens) === JSON.stringify(row.tokens),
      );
      expect(row.valid, JSON.stringify(row.argv)).toBe(true);
      // The type-git restriction follows the outcome for a new repository.
      expect(accepts(row.tokens, row.argv) === true, JSON.stringify(row.argv)).toBe(fresh?.valid);
    }
  });
});
