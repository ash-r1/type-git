import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/lfs-migrate-closure-corpus.json')
>('lfs-migrate-closure-corpus.json');

type Command = 'lfs migrate info' | 'lfs migrate import' | 'lfs migrate export';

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

describe('lfs migrate info, import and export completion closure corpus', () => {
  it('matches every git-lfs 3.8.0 outcome decided by argv and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      const result = accepts(row.command as Command, row.tokens, row.argv);
      // The repository, its remotes and its attributes decide the remaining refusals; type-git
      // refuses dash-led and multi-line --include-ref and --exclude-ref fields as policy.
      const expected =
        'policy' in row && row.policy ? false : row.valid || ('delegated' in row && row.delegated);
      if ((result === true) !== expected) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });
});
