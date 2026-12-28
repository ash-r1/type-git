import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

type Row = {
  command: 'diff' | 'diff --no-index';
  tokens: unknown[];
  argv: string[];
  valid: boolean;
  status: number;
  diagnostic: string;
};

/** Native outcomes recorded by scripts/diff-end-of-options-corpus.mjs. */
const corpus: { git: string; cases: Row[] } = readJsonFixture<{ git: string; cases: Row[] }>(
  'diff-end-of-options-corpus.json',
);

/**
 * Rows where the builder and Git differ, and why. `delegated`: Git's outcome depends on the
 * repository (a ref may have the name, or a path is outside it), so type-git leaves the word to
 * Git. Keys spell operands in braces. `restriction`: type-git refuses a shape Git accepts here. `spelling`: the argv is Git's
 * option word, which the typed API spells as an option tuple, not an operand.
 */
const KNOWN: Record<string, 'delegated' | 'restriction' | 'spelling'> = {
  // A ref such as refs/heads/-x can have these names.
  'diff --end-of-options {-x}': 'delegated',
  'diff --end-of-options {a} {-x}': 'delegated',
  'diff --end-of-options {HEAD} {-x}': 'delegated',
  'diff --end-of-options {--cached}': 'delegated',
  // Whether ":" and "HEAD^-1" resolve is left to Git, with or without the marker.
  'diff --end-of-options {:}': 'delegated',
  'diff {:}': 'delegated',
  'diff --end-of-options {HEAD^-1}': 'delegated',
  'diff {HEAD^-1}': 'delegated',
  // A path outside the repository.
  'diff --end-of-options -- {OUTSIDE/p} {OUTSIDE/q} {a}': 'delegated',
  'diff -- {OUTSIDE/p} {OUTSIDE/q} {a}': 'delegated',
  'diff --end-of-options {HEAD} -- {OUTSIDE/p} {OUTSIDE/q}': 'delegated',
  'diff {HEAD} -- {OUTSIDE/p} {OUTSIDE/q}': 'delegated',
  // With the marker, the no-index scan also reads past "--" and dash operands, so a path outside
  // the repository selects the no-index mode, which reads those words as more paths.
  'diff --end-of-options -- {OUTSIDE/p} {OUTSIDE/q}': 'delegated',
  'diff --stat --end-of-options -- {OUTSIDE/p} {OUTSIDE/q}': 'delegated',
  'diff --end-of-options {-x} -- {OUTSIDE/p} {OUTSIDE/q}': 'delegated',
  'diff --end-of-options {-x} {OUTSIDE/p} {OUTSIDE/q}': 'delegated',
  // The strict diff has no --no-index spelling.
  'diff --no-index {OUTSIDE/p} {OUTSIDE/q}': 'restriction',
  'diff --no-index --end-of-options {OUTSIDE/p} {OUTSIDE/q}': 'restriction',
  // In the no-index scope the words after the marker are paths: Git needs directories for more
  // than two, and files that this repository lacks.
  'diff --no-index --end-of-options {--} {a} {b}': 'delegated',
  'diff --no-index --end-of-options {--stat} {a}': 'delegated',
  'diff --no-index --end-of-options {--end-of-options} {a}': 'delegated',
  // The rows without the marker keep the word, which Git reads as an option.
  'diff {--cached}': 'spelling',
  'diff {--no-index} {OUTSIDE/p} {OUTSIDE/q}': 'spelling',
};

/** The row's tokens: option words as written, operands in braces. */
function display(row: Row): string {
  const words = row.tokens.map((token) =>
    Array.isArray(token) ? token.join(' ') : `{${(token as { operand: string }).operand}}`,
  );
  return [row.command, ...words].join(' ');
}

const RELEASE = /^\d+\.\d+\.\d+$/;
const SEPARATOR_RULE = /diff\.end-of-options-separator-word/;

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(row: Row): true | string {
  try {
    expect(commandArguments(row.command, row.tokens as never, true)).toEqual(row.argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('diff --end-of-options against Git', () => {
  it('records the pinned Git release', () => {
    expect(corpus.git).toMatch(RELEASE);
    expect(corpus.cases.length).toBeGreaterThan(70);
  });

  it.each(corpus.cases.map((row) => [display(row), row] as const))('%s', (key, row) => {
    const accepted = accepts(row) === true;
    const known = KNOWN[key];
    if (known === undefined) {
      expect(accepted, row.diagnostic).toBe(row.valid);
    } else if (known === 'delegated') {
      expect(row.valid).toBe(false);
      expect(accepted).toBe(true);
    } else {
      // A spelling row runs Git's option word as an operand; Git accepted it as the option.
      expect(row.valid).toBe(true);
      expect(accepted).toBe(false);
    }
  });

  it('lists only rows that are in the corpus', () => {
    const keys = new Set(corpus.cases.map(display));
    expect(Object.keys(KNOWN).filter((key) => !keys.has(key))).toEqual([]);
  });

  it('spells a later "--" as the separator, never as an operand', () => {
    const E = ['--end-of-options'];
    for (const tokens of [
      [E, { operand: '--' }, { operand: 'a' }],
      [E, { operand: 'HEAD' }, { operand: '--' }, { operand: 'a' }],
    ]) {
      expect(() => commandArguments('diff', tokens as never, true)).toThrow(SEPARATOR_RULE);
    }
    expect(commandArguments('diff', [E, ['--'], { operand: 'a' }] as never, true)).toEqual([
      'diff',
      '--end-of-options',
      '--',
      'a',
    ]);
  });
});
