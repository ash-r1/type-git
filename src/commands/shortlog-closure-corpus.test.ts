import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/shortlog-closure-corpus.json')>(
  'shortlog-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[], inRepository = true): boolean | string {
  try {
    expect(commandArguments('shortlog', tokens, inRepository)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('shortlog completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases.filter((candidate) => !('delegated' in candidate))) {
      const result = accepts(row.tokens, row.argv, !('inRepository' in row));
      // A completion helper with other words, and a final setup_revisions check outside a
      // repository (where Git skips it), are restrictions: Git accepts them, the typed API refuses
      // them.
      const expected = row.valid && !('restricted' in row);
      if ((result === true) !== expected) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('leaves object lookups and the stdin log to Git and checks the rest of argv', () => {
    const rows = corpus.cases.filter((candidate) => 'delegated' in candidate);
    expect(new Set(rows.map((row) => row.delegated))).toEqual(
      new Set(['object-resolution', 'stdin-log']),
    );
    const mismatches: string[] = [];
    for (const row of rows) {
      // Git decided the rest of argv with HEAD in place of the unresolvable name or of the stdin log.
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
