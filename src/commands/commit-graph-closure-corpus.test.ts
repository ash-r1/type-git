import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/commit-graph-closure-corpus.json')
>('commit-graph-closure-corpus.json');

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: string, tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect([...commandArguments(command as GitCommandName, tokens, true)]).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('commit-graph completion closure corpus', () => {
  it('matches every argv-decided Git 2.56.1 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases.filter((candidate) => !('delegated' in candidate))) {
      const result = accepts(row.command, row.tokens, row.argv);
      // type-git refuses --object-dir before the operation word on purpose.
      const expected = 'restricted' in row ? false : row.valid;
      if ((result === true) !== expected) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('refuses --object-dir before the operation word, which Git 2.98 no longer reads', () => {
    const rows = corpus.cases.filter((candidate) => 'restricted' in candidate);
    expect(rows.some((row) => row.valid)).toBe(true);
    for (const row of rows) {
      expect(accepts(row.command, row.tokens, row.argv)).toMatch(
        /cli\.commit-graph\.root-(no-)?object-dir/,
      );
    }
  });

  it('leaves a missing object directory to Git', () => {
    const rows = corpus.cases.filter((candidate) => 'delegated' in candidate);
    expect(new Set(rows.map((row) => row.delegated))).toEqual(new Set(['object-directory']));
  });
});
