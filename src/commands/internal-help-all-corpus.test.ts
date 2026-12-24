import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { isLiteralOperandRefusal } from '../../test/support/literal-operand.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

type Corpus = {
  cases: {
    command: string;
    tokens: unknown[];
    argv: string[];
    valid: boolean;
    delegated: boolean;
    diagnostic: string;
    help: boolean;
  }[];
};

/** Native outcomes recorded by scripts/internal-help-all-corpus.mjs. */
const corpus: Corpus = readJsonFixture<Corpus>('internal-help-all-corpus.json');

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

describe('internal --help-all corpus', () => {
  it('matches every argv-decided Git outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.command, row.tokens, row.argv);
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

  it('accepts every typed argv whose Git refusal was delegated to repository state', () => {
    const refused: string[] = [];
    for (const row of corpus.cases.filter((candidate) => candidate.delegated)) {
      const result = accepts(row.command, row.tokens, row.argv);
      if (result !== true && !isLiteralOperandRefusal(row.tokens, new GitArgumentError(result))) {
        refused.push(`${JSON.stringify(row.argv)}: ${row.diagnostic}; builder: ${result}`);
      }
    }
    expect(refused).toEqual([]);
  });

  it('records a usage exit for help after an option value and none for --help-all as a value', () => {
    const valueRows = corpus.cases.filter((row) =>
      row.tokens.some(
        (token) => Array.isArray(token) && token.length === 2 && token[1] === '--help-all',
      ),
    );
    expect(valueRows.length).toBeGreaterThan(0);
    expect(valueRows.filter((row) => row.help).map((row) => row.argv)).toEqual([]);
    const afterValue = corpus.cases.filter(
      (row) =>
        ['merge', 'rebase'].includes(row.command) &&
        row.tokens.length === 2 &&
        Array.isArray(row.tokens[0]) &&
        row.tokens[0].length === 2 &&
        Array.isArray(row.tokens[1]) &&
        row.tokens[1][0] === '--help-all',
    );
    expect(afterValue.length).toBeGreaterThan(0);
    expect(afterValue.filter((row) => !row.help).map((row) => row.argv)).toEqual([]);
  });
});
