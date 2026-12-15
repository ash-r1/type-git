import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/lfs-transfer-closure-corpus.json')
>('lfs-transfer-closure-corpus.json');

type Command = 'lfs fetch' | 'lfs pull' | 'lfs push' | 'lfs checkout' | 'lfs prune';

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

describe('lfs fetch, pull, push, checkout and prune completion closure corpus', () => {
  it('matches every git-lfs 3.8.0 outcome decided by argv and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      const result = accepts(row.command as Command, row.tokens, row.argv);
      // Remotes, references and object files are left to git-lfs, unless a refused remote hides
      // a refusal that argv decides. type-git refuses dash-prefixed remotes and references of
      // lfs fetch and lfs push, and object IDs of lfs push that are not SHA-256 hex digests.
      const expected =
        'restricted' in row || 'masked' in row
          ? false
          : row.valid || ('delegated' in row && row.delegated);
      if ((result === true) !== expected) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('witnesses the arguments type-git refuses although git-lfs accepts them', () => {
    const accepted = corpus.cases.filter((row) => 'restricted' in row && row.valid);
    expect(accepted.map((row) => row.argv.slice(1).join(' '))).toEqual(
      expect.arrayContaining([
        // git rev-parse reads these as options and the command runs for every ref
        'fetch -- origin --all',
        'fetch -- origin --branches',
        'push -- origin --all',
        // a configured remote may start with a dash
        'fetch -- -dash',
        'push -- -dash main',
        // ../ names a file outside the object store, which lfs push uploads
        'push --object-id origin ../../../outside',
      ]),
    );
  });
});
