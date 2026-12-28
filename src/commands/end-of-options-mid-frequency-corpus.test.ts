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

/** Native outcomes recorded by scripts/end-of-options-mid-frequency-corpus.mjs. */
const corpus: { git: string; cases: Row[] } = readJsonFixture<{ git: string; cases: Row[] }>(
  'end-of-options-mid-frequency-corpus.json',
);

/** remote update forwards its words to fetch, which reads "--" and dash words again. */
const FORWARDING: ReadonlySet<string> = new Set(['remote update']);
/**
 * These parsers stop at their first operand, so a marker after an operand is an operand word
 * itself, and the typed marker tuple is refused there.
 */
const STOP_AT_OPERAND: ReadonlySet<string> = new Set([
  'config',
  'config get',
  'config set',
  'config unset',
  'config remove-section',
  'config rename-section',
  'grep',
  'ls-remote',
]);
/** Whether the typed marker follows an operand in a parser that stops at its first operand. */
const markerAfterOperand = (command: string, tokens: unknown[]): boolean => {
  const index = tokens.findIndex(
    (token) => Array.isArray(token) && token[0] === '--end-of-options',
  );
  return (
    STOP_AT_OPERAND.has(command) && tokens.slice(0, index).some((token) => !Array.isArray(token))
  );
};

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

describe('--end-of-options in the mid-frequency commands', () => {
  const rows = corpus.cases.filter((row): row is DashRow => row.kind === 'dash-dash');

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
    for (const row of rows.filter(
      (candidate) =>
        candidate.reading === 'word' &&
        !markerAfterOperand(candidate.command, candidate.wordTokens),
    )) {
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

  it('refuses both spellings where remote update would forward "--" to fetch', () => {
    const accepted = rows
      .filter((row) => FORWARDING.has(row.command))
      .flatMap((row) =>
        [row.boundaryTokens, row.wordTokens].map((tokens) => [row, tokens] as const),
      )
      .filter(([row, tokens]) => accepts(row.command, tokens, row.argv) === true);
    expect(accepted.map(([row]) => row.argv)).toEqual([]);
  });

  it('refuses the grep separator spelled as a word after a skipped -- and the pattern', () => {
    // git grep --end-of-options -- x -- other: the second "--" separates revisions from paths.
    const argv = ['grep', '--end-of-options', '--', 'x', '--', 'other'];
    const word = [['--end-of-options'], ['--'], { operand: 'x' }, { operand: '--' }];
    expect(accepts('grep', [...word, { operand: 'other' }], argv)).toMatch(/separator/);
    expect(accepts('grep', [['-e', 'y'], ...word], ['grep', '-e', 'y', ...argv.slice(1, 5)])).toBe(
      true,
    );
  });

  it('refuses a typed marker after the first operand of a parser that stops there', () => {
    const pairs = corpus.cases.flatMap((row) =>
      (row.kind === 'dash-dash' ? [row.boundaryTokens, row.wordTokens] : [row.tokens]).map(
        (tokens) => [row, tokens] as const,
      ),
    );
    const afterOperand = pairs.filter(([row, tokens]) => markerAfterOperand(row.command, tokens));
    expect(afterOperand.length).toBeGreaterThan(0);
    expect(
      afterOperand
        .filter(([row, tokens]) => accepts(row.command, tokens, row.argv) === true)
        .map(([row]) => row.argv),
    ).toEqual([]);
  });
});

describe('words after --end-of-options in the mid-frequency commands', () => {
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

  it('records every command of the corpus', () => {
    expect(new Set(corpus.cases.map((row) => row.command)).size).toBe(48);
  });

  it('accepts every operand spelling Git accepts', () => {
    const refused: string[] = [];
    for (const row of rows.filter((candidate) => candidate.valid)) {
      if (
        (typedAfterMarker(row.tokens) && !helpFirst(row.tokens)) ||
        markerAfterOperand(row.command, row.tokens) ||
        FORWARDING.has(row.command)
      ) {
        continue;
      }
      const result = accepts(row.command, row.tokens, row.argv);
      // A remote name starting with a dash is a documented type-git restriction.
      if (result !== true && !result.includes('type-git restriction')) {
        refused.push(`${JSON.stringify(row.argv)}: ${result}`);
      }
    }
    expect(refused).toEqual([]);
  });

  it('refuses an option tuple after the marker, which Git reads as an operand word', () => {
    const accepted = rows
      .filter((row) => typedAfterMarker(row.tokens) && !helpFirst(row.tokens))
      .filter((row) => accepts(row.command, row.tokens, row.argv) === true);
    expect(accepted.map((row) => row.argv)).toEqual([]);
  });
});
