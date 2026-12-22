import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/empty-file-option-corpus.json')>(
  'empty-file-option-corpus.json',
);

type Row = {
  command: GitCommandName;
  tokens: readonly unknown[];
  argv: string[];
  inRepository: boolean;
  valid: boolean;
  diagnostic?: string;
};

/** Evaluate one row through the production builder; return the rejection message or null. */
function rejection(row: Row): string | null {
  try {
    expect(commandArguments(row.command, row.tokens, row.inRepository)).toEqual(row.argv);
    return null;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return error.message;
  }
}

const rows = corpus.cases as Row[];
/** Describe one mismatch with both outcomes for the failure message. */
const describeRow = (row: Row, message: string | null): string =>
  `${JSON.stringify(row.argv)}: native=${row.valid}${row.valid ? '' : ` (${row.diagnostic})`}, wrapper=${message ?? 'accepted'}`;

describe('native empty file-name values (--output, clone --reference/--separate-git-dir, Git 2.55.0)', () => {
  it('records every command form', () => {
    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.command] = (counts[row.command] ?? 0) + 1;
    }
    expect(Object.keys(counts).length).toBe(28);
    expect(counts.diff).toBe(14);
    expect(counts.clone).toBe(18);
    expect(counts.init).toBe(5);
    expect(rows.length).toBe(184);
    expect(new Set(rows.map((row) => JSON.stringify(row.argv))).size).toBe(rows.length);
    expect(rows.some((row) => row.valid)).toBe(true);
    expect(rows.some((row) => !row.valid)).toBe(true);
  });

  it('accepts exactly the rows Git accepts and serializes them unchanged', () => {
    const mismatches = rows
      .map((row) => [row, rejection(row)] as const)
      .filter(([row, message]) => (message === null) !== row.valid)
      .map(([row, message]) => describeRow(row, message));
    expect(mismatches).toEqual([]);
  });

  it('refuses each refused row through the rule for its empty value', () => {
    const expected = (row: Row): RegExp => {
      if (row.command === 'clone' || row.command === 'init') {
        return row.argv.some((word) => word === '--separate-git-dir=')
          ? /empty-reference|empty-separate-git-dir/
          : /empty-reference/;
      }
      // format-patch refuses a named --output with --stdout through its own destination rule.
      return row.argv.includes('--output=') ? /diff-output-file/ : /destination-stdout/;
    };
    const wrong = rows
      .filter((row) => !row.valid)
      .map((row) => [row, rejection(row)] as const)
      .filter(([row, message]) => message === null || !expected(row).test(message))
      .map(([row, message]) => describeRow(row, message));
    expect(wrong).toEqual([]);
  });
});
