import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { isLiteralOperandRefusal } from '../../test/support/literal-operand.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import { COMMAND_SPECS } from './generated.js';
import { initialParserPass } from './initial-parser-pass.js';
import type { GitCommandName } from './types.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/stash-transfer-corpus.json')>(
  'stash-transfer-corpus.json',
);

describe('native stash transfer parsers', () => {
  it('matches the independent native corpus and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      let accepted = false;
      let refused = false;
      try {
        const argv = commandArguments(row.command as GitCommandName, row.tokens, true);
        expect(argv).toEqual(row.argv);
        accepted = true;
      } catch (error) {
        if (!(error instanceof GitArgumentError)) {
          throw error;
        }
        refused = isLiteralOperandRefusal(row.tokens, error);
      }
      // Native acceptance of an operand object read as an option is a deliberate refusal.
      if (accepted !== row.valid && !(row.valid && refused)) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, wrapper=${accepted}, ${row.diagnostic}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });
  it('retains -- but consumes --end-of-options before literal revision operands', () => {
    for (const command of ['stash import', 'stash export'] as const) {
      expect(initialParserPass(COMMAND_SPECS[command], ['--', '-h'])).toEqual({
        exited: false,
        tokens: [],
        remaining: ['--', '-h'],
      });
      expect(initialParserPass(COMMAND_SPECS[command], ['--end-of-options', '-h'])).toEqual({
        exited: false,
        tokens: [],
        remaining: ['-h'],
      });
    }
  });
});
