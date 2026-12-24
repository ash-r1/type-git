import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

interface Case {
  command: string;
  tokens: unknown[];
  argv: string[];
  valid: boolean;
  delegated: boolean;
  diagnostic: string;
  site?: string;
}

interface Corpus {
  git: string;
  cases: Case[];
}

/** Native outcomes recorded by scripts/end-of-options-dash-word-corpus.mjs. */
const corpus: Corpus = readJsonFixture<Corpus>('end-of-options-dash-word-corpus.json');

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: string, tokens: unknown[], argv: string[]): true | string {
  try {
    expect(commandArguments(command as never, tokens as never, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('dash words after --end-of-options', () => {
  it('records refusals for refname-invalid words and acceptances for words a ref holds', () => {
    expect(corpus.cases.some((row) => row.site === 'unresolvable-dash-word')).toBe(true);
    expect(corpus.cases.some((row) => row.valid && row.tokens.length > 1)).toBe(true);
  });

  it('matches every argv-decided Git outcome', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases.filter((candidate) => !candidate.delegated)) {
      const result = accepts(row.command, row.tokens, row.argv);
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('leaves revision syntax that names no object to Git', () => {
    const refused: string[] = [];
    for (const row of corpus.cases.filter((candidate) => candidate.delegated)) {
      const result = accepts(row.command, row.tokens, row.argv);
      if (result !== true) {
        refused.push(`${JSON.stringify(row.argv)}: ${row.diagnostic}; builder: ${result}`);
      }
    }
    expect(refused).toEqual([]);
  });
});
