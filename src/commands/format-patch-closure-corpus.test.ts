import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/format-patch-closure-corpus.json')
>('format-patch-closure-corpus.json');

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: string, tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments(command as never, tokens as never, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('format-patch completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated || 'restriction' in row) {
        continue;
      }
      const result = accepts(row.command, row.tokens as unknown[], row.argv);
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every argv that Git accepted, including delegated state checks', () => {
    for (const row of corpus.cases.filter(
      (candidate) => candidate.valid && !('restriction' in candidate),
    )) {
      expect(
        accepts(row.command, row.tokens as unknown[], row.argv),
        JSON.stringify(row.argv),
      ).toBe(true);
    }
  });

  it('records the documented restriction: NONEG negations that Git does not reach', () => {
    const rows = corpus.cases.filter((row) => 'restriction' in row);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.valid, JSON.stringify(row.argv)).toBe(true);
      expect(accepts(row.command, row.tokens as unknown[], row.argv)).not.toBe(true);
    }
  });
});
