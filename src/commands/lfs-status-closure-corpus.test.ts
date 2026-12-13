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

  it('witnesses the arguments type-git refuses although git-lfs accepts them', () => {
    const accepted = corpus.cases.filter((row) => 'restricted' in row && row.valid);
    expect(accepted.map((row) => row.argv.slice(1).join(' '))).toEqual(
      expect.arrayContaining([
        // rev-list --stdin pseudo-options, after -- or behind a line feed
        'ls-files --deleted -- --branches',
        'ls-files -- HEAD --not',
        'ls-files --deleted HEAD\n--branches',
        'ls-files HEAD HEAD\n--not',
        // the hooks subcommand runs instead of lfs install or lfs uninstall
        'install hooks',
        'uninstall hooks',
        // cobra skips an empty word or a lone dash and still selects the hooks subcommand
        'install  hooks',
        'uninstall  hooks',
        'install - hooks',
        'uninstall - hooks',
        // --help consumes the empty word while cobra looks for the subcommand
        'install --help  hooks',
      ]),
    );
  });
});
