import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/write-tree-closure-corpus.json')>(
  'write-tree-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments('write-tree', tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('write-tree completion closure corpus', () => {
  it('matches every argv-decided native outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases.filter((candidate) => !('delegated' in candidate))) {
      const result = accepts(row.tokens, row.argv);
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('leaves a prefix that names no tree of the index to Git', () => {
    const rows = corpus.cases.filter((candidate) => 'delegated' in candidate);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((row) => row.delegated))).toEqual(new Set(['prefix-tree']));
    const mismatches = rows
      .filter((row) => accepts(row.tokens, row.argv) !== true)
      .map((row) => JSON.stringify(row.argv));
    expect(mismatches).toEqual([]);
  });
});
