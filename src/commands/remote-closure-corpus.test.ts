import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { isLiteralOperandRefusal } from '../../test/support/literal-operand.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/remote-closure-corpus.json')>(
  'remote-closure-corpus.json',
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

describe('remote completion closure corpus', () => {
  it('matches every argv-decided Git 2.56.1 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.command, row.tokens, row.argv);
      // A raw word that Git reads as an option is refused on purpose: typed options are tuples.
      const literal =
        row.valid &&
        result !== true &&
        isLiteralOperandRefusal(row.tokens, new GitArgumentError(result));
      // Git 2.56 answers `remote update -- -h` with fetch's usage and status 0. type-git still
      // refuses the operand, because fetch reads it as an option (see the restrictions below).
      const separator = row.argv.findIndex(
        (word: string) => word === '--' || word === '--end-of-options',
      );
      const fetchOption =
        row.valid &&
        result !== true &&
        row.argv[1] === 'update' &&
        separator > 0 &&
        row.argv.slice(separator + 1).includes('-h') &&
        result.includes('runs git fetch --multiple');
      if ((result === true) !== row.valid && !literal && !fetchOption) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every argv that Git accepted, including delegated state checks', () => {
    for (const row of corpus.cases.filter((candidate) => candidate.valid && !candidate.parser)) {
      expect(accepts(row.command, row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });
});

describe('remote type-git restrictions', () => {
  it('refuses dash-prefixed remote names that git fetch would later read as options', () => {
    for (const [command, tokens] of [
      ['remote add', [['--'], { operand: '--upload-pack=x' }, { operand: 'u' }]],
      ['remote add', [['-f'], ['--'], { operand: '-x' }, { operand: 'u' }]],
      ['remote rename', [['--'], { operand: 'o' }, { operand: '--upload-pack=x' }]],
      ['remote update', [['--'], { operand: '--upload-pack=x' }]],
      ['remote update', [['--'], { operand: 'o' }, { operand: '--' }]],
      // Git 2.56 answers this with fetch's usage and status 0; the corpus tolerates that row.
      ['remote update', [['--'], { operand: '-h' }]],
    ] as const) {
      expect(accepts(command, [...tokens], []), JSON.stringify(tokens)).toMatch(/fetch/);
    }
    // A lone - is an operand to git fetch too, and the old name of a rename is not forwarded.
    for (const [command, tokens, argv] of [
      [
        'remote add',
        [['--'], { operand: '-' }, { operand: 'u' }],
        ['remote', 'add', '--', '-', 'u'],
      ],
      ['remote update', [['--'], { operand: '-' }], ['remote', 'update', '--', '-']],
      [
        'remote rename',
        [['--'], { operand: '-o' }, { operand: 'n' }],
        ['remote', 'rename', '--', '-o', 'n'],
      ],
    ] as const) {
      expect(accepts(command, [...tokens], [...argv]), JSON.stringify(tokens)).toBe(true);
    }
  });
});
