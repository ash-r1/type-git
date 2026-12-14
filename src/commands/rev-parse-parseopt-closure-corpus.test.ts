import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/rev-parse-parseopt-closure-corpus.json')
>('rev-parse-parseopt-closure-corpus.json');

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: string, tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments(command as 'rev-parse --parseopt', tokens as never, true)).toEqual(
      argv,
    );
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('rev-parse --parseopt and --sq-quote completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases.filter(
      (candidate) => !('delegated' in candidate || 'restricted' in candidate),
    )) {
      const result = accepts(row.command, row.tokens, row.argv);
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('offers no abbreviation or --end-of-options spelling (a type-git restriction)', () => {
    const rows = corpus.cases.filter((candidate) => 'restricted' in candidate);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(accepts(row.command, row.tokens, row.argv), JSON.stringify(row.argv)).not.toBe(true);
    }
  });

  it('leaves the words after the separator to the stdin option specification', () => {
    const rows = corpus.cases.filter(
      (candidate) => 'delegated' in candidate && !('restricted' in candidate),
    );
    expect(new Set(rows.map((row) => row.delegated))).toEqual(new Set(['input-specification']));
    for (const row of rows) {
      expect(row.argv.indexOf('--')).toBeGreaterThan(1);
      expect(accepts(row.command, row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });

  it('quotes every --sq-quote word without parsing options', () => {
    const rows = corpus.cases.filter((row) => row.command === 'rev-parse --sq-quote');
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.status).toBe(0);
      expect(accepts(row.command, row.tokens, row.argv)).toBe(true);
    }
  });
});
