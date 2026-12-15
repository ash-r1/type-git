import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus =
  readJsonFixture<typeof import('../../test/fixtures/am-closure-corpus.json')>(
    'am-closure-corpus.json',
  );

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

describe('am subcommand completion closure corpus', () => {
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

  it('refuses the negated apply options that make Git abort when a patch is applied', () => {
    // Git's outcome here is a SIGABRT (delegated), so the replay above skips these rows.
    const rows = corpus.cases.filter((row) => 'signal' in row && row.signal === 'SIGABRT');
    for (const spelling of ['--no-whitespace', '--no-directory']) {
      expect(
        rows.some((row) => row.argv.includes(spelling)),
        spelling,
      ).toBe(true);
    }
    for (const row of rows) {
      expect(
        row.argv.some((word: string) => word === '--no-whitespace' || word === '--no-directory'),
      ).toBe(true);
      expect(accepts(row.command, row.tokens as unknown[], row.argv)).not.toBe(true);
    }
  });

  it('records the documented restriction: negated apply options outside help and the pre-apply modes', () => {
    const rows = corpus.cases.filter((row) => 'restriction' in row);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.valid, JSON.stringify(row.argv)).toBe(true);
      expect(accepts(row.command, row.tokens as unknown[], row.argv)).not.toBe(true);
    }
  });
});
