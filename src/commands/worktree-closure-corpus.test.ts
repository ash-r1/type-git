import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { isLiteralOperandRefusal } from '../../test/support/literal-operand.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/worktree-closure-corpus.json')>(
  'worktree-closure-corpus.json',
);

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(command: string, tokens: unknown[], argv: string[]): true | string {
  try {
    expect(commandArguments(command as GitCommandName, tokens as never, true)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

const RULE_ID = /\[cli\.worktree add\.([^\]]+)\]/;
const MASKED_RULES: ReadonlySet<string> = new Set([
  'b-name-with-commit-ish',
  'B-name-with-commit-ish',
  'empty-b',
  'empty-B',
  'detach-track',
  'dash-commit-ish',
  'default-branch',
]);

describe('worktree completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.command, row.tokens, row.argv);
      if ('restricted' in row && row.restricted) {
        // Git accepts these only because a guessed remote-tracking branch replaces the -b/-B name.
        expect(result, JSON.stringify(row.argv)).toMatch(
          /\[cli\.worktree add\.[bB]-name-with-commit-ish\]/,
        );
        continue;
      }
      // A raw word that Git reads as an option is refused on purpose: typed options are tuples.
      const literal =
        row.valid &&
        result !== true &&
        isLiteralOperandRefusal(row.tokens, new GitArgumentError(result));
      if ((result === true) !== row.valid && !literal) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every argv that Git accepted, including delegated state checks', () => {
    for (const row of corpus.cases.filter(
      (candidate) => candidate.valid && !candidate.parser && !('restricted' in candidate),
    )) {
      expect(accepts(row.command, row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });

  it('accepts every argv whose Git refusal was delegated to repository or platform state', () => {
    const refused: string[] = [];
    for (const row of corpus.cases.filter(
      (candidate) => candidate.delegated && !candidate.parser,
    )) {
      const result = accepts(row.command, row.tokens, row.argv);
      // Git reports the repository or platform refusal first, but these type-git rules check
      // what Git refuses after it whatever the repository holds: an empty or option-like branch
      // name, --track or --no-track with --detach, a commit-ish the `git branch` child reads as
      // an option, and a default branch name that every platform refuses.
      const rule = typeof result === 'string' ? RULE_ID.exec(result) : null;
      if (rule?.[1] && MASKED_RULES.has(rule[1])) {
        continue;
      }
      if (result !== true) {
        refused.push(`${JSON.stringify(row.argv)}: ${row.diagnostic}; builder: ${result}`);
      }
    }
    expect(refused).toEqual([]);
  });
});

describe('worktree type-git restrictions', () => {
  it('refuses names that the git branch child of worktree add would read as options', () => {
    for (const tokens of [
      [['-b', '-D'], { operand: '../p' }, { operand: 'other' }],
      [['-B', '--list'], { operand: '../p' }],
      [['--orphan'], ['-b', '-x'], { operand: '../p' }],
      [['--'], { operand: '../-D' }],
      [['--'], { operand: 'a/-D' }],
      [['-b', 'n'], ['--'], { operand: '../p' }, { operand: '-D' }],
      [['--'], { operand: '../p' }, { operand: '--force' }],
    ]) {
      expect(accepts('worktree add', tokens, []), JSON.stringify(tokens)).toMatch(/git branch/);
    }
    // A lone - names the previous branch, a detached worktree needs no branch name, and a path
    // that is empty or made only of separators is prefixed with the current subdirectory.
    for (const [tokens, argv] of [
      [
        [['-b', 'n'], ['--'], { operand: '../p' }, { operand: '-' }],
        ['worktree', 'add', '-b', 'n', '--', '../p', '-'],
      ],
      [
        [['-d'], ['--'], { operand: '../-D' }],
        ['worktree', 'add', '-d', '--', '../-D'],
      ],
      [
        [['--'], { operand: '' }],
        ['worktree', 'add', '--', ''],
      ],
      [
        [['--'], { operand: '//' }],
        ['worktree', 'add', '--', '//'],
      ],
      [
        [['-b', 'n'], ['--'], { operand: '-D' }],
        ['worktree', 'add', '-b', 'n', '--', '-D'],
      ],
    ] as const) {
      expect(accepts('worktree add', [...tokens], [...argv]), JSON.stringify(tokens)).toBe(true);
    }
  });
});
