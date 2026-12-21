import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/diff-tree-closure-corpus.json')>(
  'diff-tree-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments('diff-tree', tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('diff-tree completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases.filter((candidate) => !('delegated' in candidate))) {
      const result = accepts(row.tokens, row.argv);
      // A completion helper with other words is a restriction: Git lists options, the typed API
      // refuses it.
      const expected = row.valid && !('restricted' in row);
      if ((result === true) !== expected) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('leaves object lookups and object counts to Git and checks the rest of argv', () => {
    const rows = corpus.cases.filter((candidate) => 'delegated' in candidate);
    expect(new Set(rows.map((row) => row.delegated))).toEqual(
      new Set(['object-resolution', 'object-kinds', 'pending-count', 'path-words']),
    );
    const mismatches: string[] = [];
    for (const row of rows) {
      // Git decided the rest of argv with resolvable commits and two revisions in their place.
      const result = accepts(row.tokens, row.argv);
      if ((result === true) !== row.resolved) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: resolved=${row.resolved}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });
});
