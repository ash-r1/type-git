import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { isLiteralOperandRefusal } from '../../test/support/literal-operand.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/config-closure-corpus.json')>(
  'config-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: string, tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments(command as GitCommandName, tokens as never, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('config completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.command, row.tokens, row.argv);
      if ('restricted' in row && row.restricted) {
        // Git's root parser drops a leading -- before the legacy options; type-git keeps it.
        expect(result, JSON.stringify(row.argv)).toMatch(
          /options cannot follow the end-of-options|after a leading --\]$/,
        );
        continue;
      }
      // A raw word that Git reads as an option is refused on purpose: typed options are tuples.
      const literal =
        row.valid &&
        result !== true &&
        isLiteralOperandRefusal(row.tokens, new GitArgumentError(result));
      if ((result === true) !== row.valid && !literal) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every argv whose outcome Git decides from the configuration or the file system', () => {
    // Delegated rows include failures such as a missing key (`config get --global m.k` exits 1):
    // the builder must not refuse them, as another configuration could make them succeed.
    const refused: string[] = [];
    for (const row of corpus.cases.filter(
      (candidate) => candidate.delegated && !('restricted' in candidate && candidate.restricted),
    )) {
      const result = accepts(row.command, row.tokens, row.argv);
      if (result !== true) {
        refused.push(
          `${JSON.stringify(row.argv)}: ${row.status} ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(refused).toEqual([]);
  });

  it('accepts every argv that Git accepted, including delegated configuration lookups', () => {
    for (const row of corpus.cases.filter(
      (candidate) =>
        candidate.valid &&
        !candidate.parser &&
        !('restricted' in candidate && candidate.restricted),
    )) {
      expect(accepts(row.command, row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });
});
