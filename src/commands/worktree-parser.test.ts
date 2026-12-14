import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { isLiteralOperandRefusal } from '../../test/support/literal-operand.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import { COMMAND_SPECS } from './generated.js';
import { initialParserPass } from './initial-parser-pass.js';
import type { GitCommandName } from './types.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/worktree-parser-corpus.json')>(
  'worktree-parser-corpus.json',
);

describe('native worktree option parsers', () => {
  it('matches the independent native corpus and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if ('delegated' in row && row.delegated) {
        // Git decides "No pathspec was given" from the directory it runs in; see the rm closure.
        continue;
      }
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
  it('consumes end markers and retains all following path words literally', () => {
    for (const command of ['add', 'rm', 'mv', 'clean'] as const) {
      for (const marker of ['--', '--end-of-options']) {
        expect(initialParserPass(COMMAND_SPECS[command], [marker, '-h'])).toEqual({
          exited: false,
          tokens: [],
          remaining: ['-h'],
        });
      }
      expect(initialParserPass(COMMAND_SPECS[command], ['file', '-h']).exited).toBe(true);
    }
  });
});
