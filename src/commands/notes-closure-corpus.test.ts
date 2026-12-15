import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/notes-closure-corpus.json')>(
  'notes-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: string, tokens: unknown[], argv: string[]): boolean | string {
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

type Token = readonly string[] | { operand: string };
type Row = { command: string; tokens: Token[]; help?: boolean; completion?: boolean };

/**
 * Whether the --ref in effect expands (notes.c:expand_notes_ref) to an invalid ref name, in a
 * subcommand that writes the notes ref (not get-ref, list or show, which only print or read it,
 * nor merge --commit or --abort). Decided here from the tokens with a small independent check
 * that covers the corpus vocabulary: an empty last component, '..' and '@{'.
 */
function invalidNotesRef(row: Row): boolean {
  if (['notes get-ref', 'notes list', 'notes show'].includes(row.command)) {
    return false;
  }
  // notes merge --commit and --abort finish or drop the merge in progress without --ref.
  if (
    row.command === 'notes merge' &&
    row.tokens.some((token) => Array.isArray(token) && ['--commit', '--abort'].includes(token[0]))
  ) {
    return false;
  }
  let ref: string | undefined;
  for (const token of row.tokens) {
    if (Array.isArray(token) && token[0] === '--ref') {
      ref = token[1];
    }
    if (Array.isArray(token) && token[0] === '--no-ref') {
      ref = undefined;
    }
  }
  if (ref === undefined) {
    return false;
  }
  const expanded = ref.startsWith('refs/notes/')
    ? ref
    : ref.startsWith('notes/')
      ? `refs/${ref}`
      : `refs/notes/${ref}`;
  return expanded.endsWith('/') || expanded.includes('..') || expanded.includes('@{');
}

describe('notes subcommand completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases as (Row & (typeof corpus.cases)[number])[]) {
      const result = accepts(row.command, row.tokens as unknown[], row.argv);
      if (row.completion && row.tokens.length > 1) {
        // Git honors a completion helper after a parent --ref; type-git counts --ref among the
        // words the helper must be alone with and refuses it.
        if (result === true) {
          mismatches.push(`${JSON.stringify(row.argv)}: expected the completion-word refusal`);
        }
        continue;
      }
      // type-git restriction: Git reads no notes from an invalid --ref and refuses to write it,
      // so the builder refuses it whatever Git reports; parser exits happen first. When Git
      // refuses the argv for another reason too, any refusal agrees.
      if (!(row.help || row.completion) && invalidNotesRef(row)) {
        if (result === true || (row.valid && !/wrapper\.notes\.[a-z-]+-ref/.test(result))) {
          mismatches.push(`${JSON.stringify(row.argv)}: expected the notes ref refusal`);
        }
        continue;
      }
      if (row.delegated) {
        continue;
      }
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every argv that Git accepted, including delegated state checks', () => {
    for (const row of (corpus.cases as (Row & (typeof corpus.cases)[number])[]).filter(
      (candidate) =>
        candidate.help ||
        (candidate.completion
          ? candidate.tokens.length === 1
          : candidate.valid && !invalidNotesRef(candidate)),
    )) {
      expect(
        accepts(row.command, row.tokens as unknown[], row.argv),
        JSON.stringify(row.argv),
      ).toBe(true);
    }
  });
});
