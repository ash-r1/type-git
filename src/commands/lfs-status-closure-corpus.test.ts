import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/lfs-status-closure-corpus.json')>(
  'lfs-status-closure-corpus.json',
);

type Command =
  | 'lfs status'
  | 'lfs ls-files'
  | 'lfs install'
  | 'lfs install hooks'
  | 'lfs uninstall'
  | 'lfs uninstall hooks';

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: Command, tokens: unknown[], argv: string[]): boolean | string {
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

describe('lfs status, ls-files, install and uninstall completion closure corpus', () => {
  it('matches every git-lfs 3.8.0 outcome decided by argv and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      const result = accepts(row.command as Command, row.tokens, row.argv);
      // Object resolution is left to git-lfs; type-git refuses dash-prefixed references.
      const expected =
        'restricted' in row ? false : row.valid || ('delegated' in row && row.delegated);
      if ((result === true) !== expected) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('witnesses the dash-prefixed references git-lfs would read as rev-list pseudo-options', () => {
    const accepted = corpus.cases.filter((row) => 'restricted' in row && row.valid);
    expect(accepted.map((row) => row.argv.slice(2).join(' '))).toEqual(
      expect.arrayContaining(['--deleted -- --branches', '-- HEAD --not']),
    );
  });
});
