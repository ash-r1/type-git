import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

type Outcome = { command: string; argv: string[]; valid: boolean; diagnostic: string };
/** One argv with a "--" after the marker, in both API spellings, and Git's reading of it. */
type DashRow = Outcome & {
  kind: 'dash-dash';
  reading?: 'boundary' | 'word';
  boundaryTokens: unknown[];
  wordTokens: unknown[];
};
type PlainRow = Outcome & { kind: 'plain'; tokens: unknown[] };
type Row = DashRow | PlainRow;

/** Native outcomes recorded by scripts/end-of-options-operand-phase-corpus.mjs. */
const corpus: { git: string; cases: Row[] } = readJsonFixture<{ git: string; cases: Row[] }>(
  'end-of-options-operand-phase-corpus.json',
);

/** Pull forwards its repository and refspec words to fetch, which reads "--" again. */
const FORWARDING: ReadonlySet<string> = new Set(['pull']);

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

describe('--end-of-options before the operand phase', () => {
  const rows = corpus.cases.filter((row): row is DashRow => row.kind === 'dash-dash');

  it('records both readings of a later "--" and every priority parse-options command', () => {
    expect(rows.some((row) => row.reading === 'boundary')).toBe(true);
    expect(rows.some((row) => row.reading === 'word')).toBe(true);
    expect(new Set(corpus.cases.map((row) => row.command)).size).toBe(15);
  });

  it('accepts at most one spelling of "--" for one argv', () => {
    const both = rows.filter(
      (row) =>
        accepts(row.command, row.boundaryTokens, row.argv) === true &&
        accepts(row.command, row.wordTokens, row.argv) === true,
    );
    expect(both.map((row) => row.argv)).toEqual([]);
  });

  it('spells the "--" Git reads as an operand word as { operand: "--" } only', () => {
    const mismatches: string[] = [];
    for (const row of rows.filter((candidate) => candidate.reading === 'word')) {
      const boundary = accepts(row.command, row.boundaryTokens, row.argv);
      if (boundary === true) {
        mismatches.push(`${JSON.stringify(row.argv)}: ["--"] accepted`);
      }
      const word = accepts(row.command, row.wordTokens, row.argv);
      if (row.valid && word !== true) {
        mismatches.push(`${JSON.stringify(row.argv)}: { operand: '--' } refused: ${word}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('spells the "--" Git reads as the boundary as ["--"] only', () => {
    const mismatches: string[] = [];
    for (const row of rows.filter((candidate) => candidate.reading === 'boundary')) {
      const word = accepts(row.command, row.wordTokens, row.argv);
      if (word === true) {
        mismatches.push(`${JSON.stringify(row.argv)}: { operand: '--' } accepted`);
      }
      const boundary = accepts(row.command, row.boundaryTokens, row.argv);
      if (row.valid && !FORWARDING.has(row.command) && boundary !== true) {
        mismatches.push(`${JSON.stringify(row.argv)}: ["--"] refused: ${boundary}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('decides stash push the same way through the stash parent', () => {
    const differences = rows
      .filter((row) => row.command === 'stash push')
      .flatMap((row) =>
        [row.boundaryTokens, row.wordTokens].map((tokens) => [row, tokens] as const),
      )
      .filter(
        ([row, tokens]) =>
          (accepts('stash push', tokens, row.argv) === true) !==
          (accepts('stash', [{ operand: 'push' }, ...tokens], row.argv) === true),
      );
    expect(differences.map(([row]) => row.argv)).toEqual([]);
  });

  it('refuses both spellings where pull would forward "--" to fetch', () => {
    const accepted = rows
      .filter((row) => FORWARDING.has(row.command))
      .flatMap((row) =>
        [row.boundaryTokens, row.wordTokens].map((tokens) => [row, tokens] as const),
      )
      .filter(([row, tokens]) => accepts(row.command, tokens, row.argv) === true);
    expect(accepted.map(([row]) => row.argv)).toEqual([]);
  });
});

describe('words after --end-of-options', () => {
  const rows = corpus.cases.filter((row): row is PlainRow => row.kind === 'plain');
  const marker = (tokens: unknown[]): number =>
    tokens.findIndex((token) => Array.isArray(token) && token[0] === '--end-of-options');
  /** An option tuple after the marker, which Git would read as an operand word. */
  const typedAfterMarker = (tokens: unknown[]): boolean => {
    const index = marker(tokens);
    return index >= 0 && tokens.slice(index + 1).some((token) => Array.isArray(token));
  };
  /** Help before the marker exits before Git reads the words after it. */
  const helpFirst = (tokens: unknown[]): boolean =>
    tokens
      .slice(0, marker(tokens))
      .some((token) => Array.isArray(token) && token.length === 1 && token[0] === '-h');

  it('accepts every operand spelling Git accepts', () => {
    const refused: string[] = [];
    for (const row of rows.filter((candidate) => candidate.valid)) {
      if (typedAfterMarker(row.tokens) && !helpFirst(row.tokens)) {
        continue;
      }
      const result = accepts(row.command, row.tokens, row.argv);
      if (result !== true) {
        refused.push(`${JSON.stringify(row.argv)}: ${result}`);
      }
    }
    expect(refused).toEqual([]);
  });

  it('refuses a marker that a LASTARG_DEFAULT option takes as its value', () => {
    // Git names the marker as the option's value.
    const valued = rows.filter((row) => row.diagnostic.endsWith('object name --end-of-options'));
    expect(valued.length).toBeGreaterThan(0);
    expect(valued.every((row) => !row.valid)).toBe(true);
    expect(
      valued
        .filter((row) => accepts(row.command, row.tokens, row.argv) === true)
        .map((row) => row.argv),
    ).toEqual([]);
  });

  it('refuses an option tuple after the marker, which Git reads as an operand word', () => {
    const accepted = rows
      .filter((row) => typedAfterMarker(row.tokens) && !helpFirst(row.tokens))
      .filter((row) => accepts(row.command, row.tokens, row.argv) === true);
    expect(accepted.map((row) => row.argv)).toEqual([]);
  });
});
