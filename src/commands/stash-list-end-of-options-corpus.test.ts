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
  }[];
};

/** Native outcomes recorded by scripts/stash-list-end-of-options-corpus.mjs. */
const corpus: Corpus = readJsonFixture<Corpus>('stash-list-end-of-options-corpus.json');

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

describe('stash list --end-of-options corpus', () => {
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

  it('accepts every typed argv whose Git refusal was delegated to the repository', () => {
    const refused: string[] = [];
    for (const row of corpus.cases.filter((candidate) => candidate.delegated)) {
      const result = accepts(row.command, row.tokens, row.argv);
      if (result !== true && !isLiteralOperandRefusal(row.tokens, new GitArgumentError(result))) {
        refused.push(`${JSON.stringify(row.argv)}: ${row.diagnostic}; builder: ${result}`);
      }
    }
    expect(refused).toEqual([]);
  });

  it('reads a dash operand after the marker as a revision, as log does', () => {
    const E = ['--end-of-options'];
    for (const command of ['log', 'stash show', 'stash list'] as const) {
      expect(commandArguments(command, [E, { operand: '-x' }] as never, true)).toEqual([
        ...command.split(' '),
        '--end-of-options',
        '-x',
      ]);
      // The revision parser takes a later raw "--" as its separator: spell it ['--'].
      expect(() => commandArguments(command, [E, { operand: '--' }] as never, true)).toThrow(
        GitArgumentError,
      );
    }
    // Without the marker log reads the retained word as an option.
    expect(() => commandArguments('stash list', [{ operand: '-x' }] as never, true)).toThrow(
      GitArgumentError,
    );
    // A marker word that is the separate value of an option before it is that value, so log
    // still reads the later word as an option (--default --end-of-options -p prints patches).
    expect(() =>
      commandArguments(
        'stash list',
        [['--default', '--end-of-options'], { operand: '-p' }] as never,
        true,
      ),
    ).toThrow(GitArgumentError);
    expect(
      commandArguments(
        'stash list',
        [['--default', '--end-of-options'], E, { operand: '-p' }] as never,
        true,
      ),
    ).toEqual(['stash', 'list', '--default', '--end-of-options', '--end-of-options', '-p']);
    expect(
      commandArguments('stash list', [['--default', 'HEAD'], E, { operand: '-p' }] as never, true),
    ).toEqual(['stash', 'list', '--default', 'HEAD', '--end-of-options', '-p']);
  });
});
