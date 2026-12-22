import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/submodule-closure-corpus.json')>(
  'submodule-closure-corpus.json',
);

type Row = (typeof corpus.cases)[number] & { delegated?: string; restricted?: string };

/**
 * The helper of the baseline Git accepts -i (Git 2.56 added it; the strict runner probes the
 * installed helper for it).
 */
const BASELINE_ABI = { longBits: 64, sizeTBits: 64, submoduleInitAlias: true } as const;

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(row: Row): boolean | string {
  try {
    expect(
      commandArguments(row.command as GitCommandName, row.tokens as never, true, BASELINE_ABI),
    ).toEqual(row.argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

const rows = corpus.cases as Row[];

describe('submodule completion closure corpus', () => {
  it('matches every argv-decided Git outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of rows.filter((candidate) => !(candidate.delegated || candidate.restricted))) {
      const result = accepts(row);
      if ((result === true) !== row.valid) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('refuses the type-git restrictions', () => {
    for (const row of rows.filter((candidate) => candidate.restricted)) {
      expect(accepts(row), JSON.stringify(row.argv)).not.toBe(true);
    }
  });

  it('leaves the repository, the submodule state and the foreach command to Git', () => {
    const delegated = rows.filter((candidate) => candidate.delegated && !candidate.restricted);
    expect(new Set(delegated.map((row) => row.delegated))).toEqual(
      new Set([
        'pathspec',
        'foreach-command',
        'gitmodules',
        'index',
        'repository',
        'windows-separator',
      ]),
    );
    // A row that the repository state already refuses may also break an argv rule that Git
    // checks later (or earlier, in another state). The builder may refuse it only with a rule
    // that an argv-decided row of the corpus witnesses as a Git refusal.
    const ruleOf = (message: string) => /\[(cli\.[^\]]+)\]/.exec(message)?.[1] ?? '';
    const witnessed = new Set(
      rows
        .filter((row) => !(row.delegated || row.restricted || row.valid))
        .map((row) => accepts(row))
        .flatMap((result) => {
          const rule = typeof result === 'string' ? ruleOf(result) : undefined;
          return rule ? [rule] : [];
        }),
    );
    const refused = delegated
      .map((row) => [row, accepts(row)] as const)
      .filter(([, result]) => result !== true && !witnessed.has(ruleOf(String(result))))
      .map(([row, result]) => `${JSON.stringify(row.argv)} ${row.delegated} ${result}`);
    expect(refused).toEqual([]);
  });
});
