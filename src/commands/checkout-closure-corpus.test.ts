import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/checkout-closure-corpus.json')>(
  'checkout-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments('checkout', tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

type Row = (typeof corpus.cases)[number] & { modeDependent?: boolean; fileDependent?: boolean };

describe('checkout completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases as Row[]) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.tokens, row.argv);
      // A refusal that depends on whether the lone operand resolves, or on whether the pathspec
      // file yields a pathspec, is left to Git.
      if (row.modeDependent || row.fileDependent) {
        if (result !== true) {
          mismatches.push(
            `${JSON.stringify(row.argv)}: mode- or file-dependent but refused: ${result}`,
          );
        }
        continue;
      }
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every argv that Git accepted, including delegated state checks', () => {
    for (const row of corpus.cases.filter((candidate) => candidate.valid)) {
      expect(accepts(row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });
});
