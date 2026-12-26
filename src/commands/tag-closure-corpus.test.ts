import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus =
  readJsonFixture<typeof import('../../test/fixtures/tag-closure-corpus.json')>(
    'tag-closure-corpus.json',
  );

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments('tag', tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

const LAST_WORD_DEFAULTS: readonly string[] = [
  '--contains',
  '--no-contains',
  '--with',
  '--without',
  '--merged',
  '--no-merged',
  '--points-at',
];
/**
 * A bare LASTARG_DEFAULT tuple followed by another token, before any help word: Git takes that
 * token as the option's value, so the typed API refuses it (a type-git restriction; see
 * test/fixtures/last-arg-default-corpus.json).
 */
function bareLastWordDefault(tokens: unknown[]): boolean {
  for (const [index, token] of tokens.entries()) {
    if (!Array.isArray(token)) {
      continue;
    }
    if (['--', '-h', '--help', '--help-all'].includes(token[0])) {
      return false;
    }
    if (
      (token.length === 1 || token[1] === undefined) &&
      LAST_WORD_DEFAULTS.includes(token[0]) &&
      index < tokens.length - 1
    ) {
      return true;
    }
  }
  return false;
}

describe('tag completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.tokens, row.argv);
      if ((result === true) !== (row.valid && !bareLastWordDefault(row.tokens))) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every argv that Git accepted, including delegated state checks', () => {
    // The refused bare LASTARG_DEFAULT rows are checked by last-arg-default-corpus.test.ts.
    const accepted = corpus.cases.filter(
      (candidate) => candidate.valid && !bareLastWordDefault(candidate.tokens),
    );
    for (const row of accepted) {
      expect(accepts(row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });
});
