import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/for-each-ref-closure-corpus.json')
>('for-each-ref-closure-corpus.json');

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments('for-each-ref', tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('for-each-ref completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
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

  it('leaves object lookups to Git and checks the rest of argv', () => {
    const rows = corpus.cases.filter((candidate) => 'delegated' in candidate);
    expect(new Set(rows.map((row) => row.delegated))).toEqual(new Set(['object-values']));
    const mismatches: string[] = [];
    for (const row of rows) {
      // Git decided the rest of argv with HEAD in place of each unresolvable word.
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
