import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/path-commands-closure-corpus.json')
>('path-commands-closure-corpus.json');

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: string, tokens: unknown[], argv: string[]): boolean | string {
  try {
    expect(commandArguments(command as 'rm', tokens, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('clean, rm and mv completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.command, row.tokens, row.argv);
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every delegated argv, whose refusal depends on repository state', () => {
    for (const row of corpus.cases.filter((candidate) => candidate.delegated)) {
      // clean.requireForce refuses before every argv check of clean; the corpus replays those
      // words after -n, where the first test compares them. Git also refuses an unknown option
      // after configuration has been read.
      const refusedLater =
        row.diagnostic.startsWith('fatal: clean.requireForce') || row.argv.includes('--bogus');
      if (refusedLater) {
        continue;
      }
      if (/^fatal: (Invalid pathspec magic |.*is outside repository at )/.test(row.diagnostic)) {
        // Git refuses the magic or the location first; with an ordinary path in its place the
        // builder must decide exactly as for that path (GIT_LITERAL_PATHSPECS disables magic).
        const plain = (word: string) =>
          word.startsWith(':(') || word.startsWith('../')
            ? row.command === 'rm'
              ? 'a'
              : row.command === 'mv'
                ? 'c'
                : 'u'
            : word;
        const tokens = row.tokens.map((token: unknown) =>
          !Array.isArray(token) && typeof token === 'object' && token !== null && 'operand' in token
            ? { operand: plain(String(token.operand)) }
            : token,
        );
        const rule = (result: boolean | string) =>
          result === true ? true : (/\[[^\]]+\]/.exec(String(result))?.[0] ?? result);
        const expected = rule(accepts(row.command, tokens, row.argv.map(plain)));
        expect(rule(accepts(row.command, row.tokens, row.argv)), JSON.stringify(row.argv)).toBe(
          expected,
        );
        continue;
      }
      expect(accepts(row.command, row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });

  it('accepts every argv that Git accepted, including delegated state checks', () => {
    for (const row of corpus.cases.filter((candidate) => candidate.valid)) {
      expect(accepts(row.command, row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });
});
