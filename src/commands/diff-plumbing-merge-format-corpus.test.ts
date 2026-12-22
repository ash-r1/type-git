import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/diff-plumbing-merge-format-corpus.json')
>('diff-plumbing-merge-format-corpus.json');

type Row = {
  command: 'diff' | 'diff-files' | 'diff-index' | 'diff-tree';
  tokens: readonly unknown[];
  argv: string[];
  valid: boolean;
  diagnostic?: string;
  restricted?: string;
};

/** Evaluate one row through the production builder; return the rejection message or null. */
function rejection(row: Row): string | null {
  try {
    expect(commandArguments(row.command, row.tokens, true)).toEqual(row.argv);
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

describe('native diff/diff-files/diff-index/diff-tree merge-format and completion words (baseline Git)', () => {
  it('records every command form', () => {
    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.command] = (counts[row.command] ?? 0) + 1;
    }
    expect(counts).toEqual({
      diff: 1701,
      'diff-files': 575,
      'diff-index': 1673,
      'diff-tree': 575,
    });
    expect(new Set(rows.map((row) => JSON.stringify(row.argv))).size).toBe(rows.length);
  });

  it('accepts exactly the rows Git accepts and serializes them unchanged', () => {
    const mismatches = rows
      .filter((row) => row.restricted === undefined)
      .map((row) => [row, rejection(row)] as const)
      .filter(([row, message]) => (message === null) !== row.valid)
      .map(([row, message]) => describeRow(row, message));
    expect(mismatches).toEqual([]);
  });

  it('refuses a completion word after other words (a restriction: Git accepts it)', () => {
    const restricted = rows.filter((row) => row.restricted === 'completion');
    expect(restricted.length).toBe(12);
    expect(restricted.every((row) => row.valid)).toBe(true);
    expect(restricted.filter((row) => rejection(row) === null).map((row) => row.argv)).toEqual([]);
  });
});
