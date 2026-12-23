import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { isLiteralOperandRefusal } from '../../test/support/literal-operand.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/parent-scopes-closure-corpus.json')
>('parent-scopes-closure-corpus.json');

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: string, tokens: unknown[], argv: string[]): true | string {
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

describe('parent scope completion closure corpus', () => {
  it('matches every argv-decided Git 2.56.1 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.command, row.tokens, row.argv);
      // A raw word that Git reads as an option is refused on purpose: typed options are tuples.
      const literal =
        row.valid &&
        result !== true &&
        isLiteralOperandRefusal(row.tokens, new GitArgumentError(result));
      if ((result === true) !== row.valid && !literal) {
        mismatches.push(
          `${row.state} ${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every argv whose Git refusal was delegated to repository state', () => {
    const refused: string[] = [];
    // Parser rows spell a help word as a typed option; after -- or --end-of-options Git reads it as
    // a bisection term instead, which the bisection state then refuses.
    for (const row of corpus.cases.filter(
      (candidate) => candidate.delegated && !('parser' in candidate),
    )) {
      const result = accepts(row.command, row.tokens, row.argv);
      if (result !== true) {
        refused.push(
          `${row.state} ${JSON.stringify(row.argv)}: ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(refused).toEqual([]);
  });
});
