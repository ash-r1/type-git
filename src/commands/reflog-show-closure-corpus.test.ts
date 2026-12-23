import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import { commandSpecs } from './catalogue.js';

const corpus = readJsonFixture<
  typeof import('../../test/fixtures/reflog-show-closure-corpus.json')
>('reflog-show-closure-corpus.json');

type Row = {
  command: 'reflog show' | 'reflog';
  group: 'options' | 'combinations' | 'operands';
  tokens: readonly unknown[];
  argv: string[];
  valid: boolean;
  validWithCommitGraph?: boolean;
  diagnostic?: string;
  delegated?: string;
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

describe.each([
  'reflog show',
  'reflog',
] as const)('native %s option grammar, rule combinations and operand forms (Git 2.56.1)', (command) => {
  const own = rows.filter((row) => row.command === command);

  it('accepts exactly the grammar-decided rows Git accepts and serializes them unchanged', () => {
    const mismatches = own
      .filter((row) => row.delegated === undefined)
      .map((row) => [row, rejection(row)] as const)
      .filter(([row, message]) => (message === null) !== row.valid)
      .map(([row, message]) => describeRow(row, message));
    expect(mismatches).toEqual([]);
  });

  it('never rejects a native-owned row that Git accepted', () => {
    // A row Git accepted only in the copy with a commit-graph counts as accepted.
    // Repository, commit-graph, regex, configuration, content, filesystem, line-range and
    // undefined-behavior outcomes stay with Git: a native refusal there is not a static rule,
    // but a native acceptance must not be refused.
    const unsound = own
      .filter(
        (row) => row.delegated !== undefined && (row.valid || row.validWithCommitGraph === true),
      )
      .map((row) => [row, rejection(row)] as const)
      .filter(([, message]) => message !== null)
      .map(([row, message]) => describeRow(row, message));
    expect(unsound).toEqual([]);
  });

  it('refuses every row on which Git crashed', () => {
    // A negative final --max-count-oldest makes the oldest-first reflog walk crash (SIGSEGV);
    // a native crash is never acceptance, so the typed API refuses it.
    const crashed = own.filter((row) => typeof (row as { status?: unknown }).status === 'string');
    expect(crashed.length).toBeGreaterThan(0);
    const accepted = crashed
      .filter((row) => rejection(row) === null)
      .map((row) => describeRow(row, null));
    expect(accepted).toEqual([]);
  });

  it('samples every typed option spelling', () => {
    const spec = commandSpecs()[command] as { options: Record<string, unknown> };
    // Help, completion and --end-of-options exits are covered by the parser-exit corpora.
    const exits = new Set([
      '-h',
      '--help',
      '--help-all',
      '--git-completion-helper',
      '--git-completion-helper-all',
      '--end-of-options',
    ]);
    const sampled = new Set(
      own.flatMap((row) =>
        row.tokens.flatMap((token) => (Array.isArray(token) ? [token[0] as string] : [])),
      ),
    );
    const missing = Object.keys(spec.options).filter(
      (name) => !(exits.has(name) || sampled.has(name)),
    );
    expect(missing).toEqual([]);
  });
});
