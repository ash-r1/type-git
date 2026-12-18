import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/ls-files-closure-corpus.json')>(
  'ls-files-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments('ls-files', tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('ls-files completion closure corpus', () => {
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

  it('leaves tree lookups, exclude files and the format language to Git and checks the rest', () => {
    const rows = corpus.cases.filter((candidate) => 'delegated' in candidate);
    expect(new Set(rows.map((row) => row.delegated))).toEqual(
      new Set(['tree-ish', 'exclude-file', 'format-language']),
    );
    const mismatches: string[] = [];
    for (const row of rows) {
      // Git decided the rest of argv with HEAD, a readable file or %(path) in their place.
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
