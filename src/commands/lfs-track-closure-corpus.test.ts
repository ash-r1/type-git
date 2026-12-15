import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/lfs-track-closure-corpus.json')>(
  'lfs-track-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(
  command: 'lfs track' | 'lfs untrack',
  tokens: unknown[],
  argv: string[],
): boolean | string {
  try {
    expect(commandArguments(command, tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('lfs track and lfs untrack completion closure corpus', () => {
  it('matches every git-lfs 3.8.0 outcome in a fresh repository and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases.filter((candidate) => candidate.state === 'empty')) {
      const result = accepts(row.command as 'lfs track' | 'lfs untrack', row.tokens, row.argv);
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('leaves patterns that match only blocklisted index entries to git-lfs', () => {
    const rows = corpus.cases.filter((candidate) => candidate.state === 'blocklisted');
    expect(rows.some((row) => row.site === 'blocklist')).toBe(true);
    for (const row of rows) {
      // The refusal depends on the index, not on argv: the builder accepts every one.
      expect(accepts('lfs track', row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });
});
