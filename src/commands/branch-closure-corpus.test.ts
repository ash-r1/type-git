import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

type Part = typeof import('../../test/fixtures/branch-closure-corpus/part-01.json');
type Row = Part['cases'][number];

/** The corpus is split into parts (scripts/branch-closure-corpus.mjs); read them in order. */
const corpus: { cases: Row[] } = {
  cases: readdirSync(new URL('../../test/fixtures/branch-closure-corpus/', import.meta.url))
    .filter((name) => name.endsWith('.json'))
    .sort()
    .flatMap((name) => readJsonFixture<Part>(`branch-closure-corpus/${name}`).cases as Row[]),
};

/** Whether the strict API accepts a corpus row, checking the serialized argv when it does. */
function accepts(row: Row): boolean {
  try {
    expect(commandArguments('branch', row.tokens as never, true)).toEqual(row.argv);
    return true;
  } catch (error) {
    if (error instanceof GitArgumentError) {
      return false;
    }
    throw error;
  }
}

const LAST_WORD_DEFAULTS: readonly string[] = [
  '--contains',
  '--no-contains',
  '--with',
  '--without',
  '--merged',
  '--no-merged',
];
/**
 * A bare LASTARG_DEFAULT tuple followed by another token, before any help word: Git takes that
 * token as the option's value, so the typed API refuses it (a type-git restriction).
 */
function bareLastWordDefault(row: Row): boolean {
  const tokens = row.tokens as unknown[];
  for (const [index, token] of tokens.entries()) {
    if (!Array.isArray(token)) {
      continue;
    }
    if (
      token[0] === '--' ||
      token[0] === '-h' ||
      token[0] === '--help' ||
      token[0] === '--help-all'
    ) {
      return false;
    }
    if (token.length === 1 && LAST_WORD_DEFAULTS.includes(token[0]) && index < tokens.length - 1) {
      return true;
    }
  }
  return false;
}

describe('branch completion closure corpus', () => {
  it('matches every independent baseline Git outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    // Every part but the last holds 1,000 cases, so a missing part shows up as a short corpus.
    expect(corpus.cases.length).toBeGreaterThan(10_000);
    for (const row of corpus.cases) {
      const accepted = accepts(row);
      // Refusals that depend on which branches exist are left to native Git.
      const expected = (row.valid || row.state) && !bareLastWordDefault(row);
      if (accepted !== expected) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, wrapper=${accepted}, ${row.diagnostic}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });
});
