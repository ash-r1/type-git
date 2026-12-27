import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

type Row = {
  command: string;
  tokens: unknown[];
  argv: string[];
  valid: boolean;
  diagnostic: string;
  valueTaken: boolean;
};

/** Native outcomes recorded by scripts/last-arg-default-corpus.mjs. */
const corpus: { git: string; cases: Row[] } = readJsonFixture<{ git: string; cases: Row[] }>(
  'last-arg-default-corpus.json',
);
const OPTIONS: readonly string[] = [
  '--contains',
  '--no-contains',
  '--with',
  '--without',
  '--merged',
  '--no-merged',
  '--points-at',
];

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
/** The index of the bare LASTARG_DEFAULT tuple. */
const bare = (row: Row): number =>
  row.tokens.findIndex(
    (token) => Array.isArray(token) && token.length === 1 && OPTIONS.includes(token[0] as string),
  );
const helpFirst = (row: Row): boolean =>
  row.tokens.slice(0, bare(row)).some((token) => Array.isArray(token) && token[0] === '-h');

describe('LASTARG_DEFAULT options of branch and tag', () => {
  it('witnesses, for every option, Git taking the next word as the value', () => {
    for (const command of ['branch', 'tag']) {
      for (const option of OPTIONS.filter((name) => command === 'tag' || name !== '--points-at')) {
        expect(
          corpus.cases.some(
            (row) => row.command === command && row.valueTaken && row.argv.includes(option),
          ),
          `${command} ${option}`,
        ).toBe(true);
      }
    }
  });

  it('refuses a bare option that another token follows, unless help exits first', () => {
    const accepted = corpus.cases
      .filter((row) => bare(row) < row.tokens.length - 1 && !helpFirst(row))
      .filter((row) => accepts(row.command, row.tokens, row.argv) === true);
    expect(accepted.map((row) => row.argv)).toEqual([]);
  });

  it('accepts a bare option as the last token, and every row after help', () => {
    const refused = corpus.cases
      .filter((row) => bare(row) === row.tokens.length - 1 || helpFirst(row))
      .map((row) => [row, accepts(row.command, row.tokens, row.argv)] as const)
      .filter(([row, result]) => row.valid && result !== true);
    expect(refused.map(([row, result]) => `${row.argv.join(' ')}: ${result}`)).toEqual([]);
  });

  it('accepts the value spelled in the tuple where Git took the next word', () => {
    const refused: string[] = [];
    for (const row of corpus.cases.filter((candidate) => candidate.valueTaken && candidate.valid)) {
      const index = bare(row);
      const next = row.tokens[index + 1] as { operand: string };
      const tokens = [
        ...row.tokens.slice(0, index),
        [(row.tokens[index] as string[])[0], next.operand],
        ...row.tokens.slice(index + 2),
      ];
      const argv = [...row.argv.slice(0, index + 1), `${(tokens[index] as string[]).join('=')}`];
      const result = accepts(row.command, tokens, [...argv, ...row.argv.slice(index + 3)]);
      if (result !== true) {
        refused.push(`${row.argv.join(' ')}: ${result}`);
      }
    }
    expect(refused).toEqual([]);
  });
});

describe('tag LASTARG_DEFAULT boundaries', () => {
  it('refuses a following separator or help word, and accepts help before the option', () => {
    for (const following of [[['--'], { operand: 'v1' }], [['-h']], [['--help-all']]]) {
      expect(() => commandArguments('tag', [['--contains'], ...following] as never, true)).toThrow(
        GitArgumentError,
      );
    }
    expect(
      commandArguments('tag', [['--help-all'], ['--contains'], ['-l']] as never, true),
    ).toEqual(['tag', '--help-all', '--contains', '-l']);
    expect(
      commandArguments('tag', [['--no-points-at'], ['--points-at', 'v1']] as never, true),
    ).toEqual(['tag', '--no-points-at', '--points-at=v1']);
  });
});

describe('a LASTARG_DEFAULT tuple with an undefined value', () => {
  it('is the bare flag, refused before another token and accepted as the last one', () => {
    expect(() =>
      commandArguments('branch', [['--merged', undefined], { operand: 'x' }] as never, true),
    ).toThrow(GitArgumentError);
    expect(() =>
      commandArguments('branch', [['--contains', undefined], ['-a']] as never, true),
    ).toThrow(GitArgumentError);
    expect(commandArguments('branch', [['--contains', undefined]] as never, true)).toEqual([
      'branch',
      '--contains',
    ]);
    expect(() =>
      commandArguments('tag', [['--points-at', undefined], ['-l']] as never, true),
    ).toThrow(GitArgumentError);
    expect(commandArguments('tag', [['-l'], ['--points-at', undefined]] as never, true)).toEqual([
      'tag',
      '-l',
      '--points-at',
    ]);
  });
});

describe('a bare LASTARG_DEFAULT tuple after another invalid word', () => {
  // Git parses the words before the option first and stops at the first problem; the checks it
  // makes after parsing (such as a --sort key or -d with --contains) come after the option's.
  it('reports the earlier word first, as Git 2.43 and 2.55 do', () => {
    const refusal = (command: string, tokens: unknown[]): string => {
      try {
        commandArguments(command as never, tokens as never, true);
      } catch (error) {
        if (error instanceof GitArgumentError) {
          return error.message;
        }
        throw error;
      }
      return 'accepted';
    };
    // git branch --bogus --contains -a: error: unknown option `bogus'
    expect(refusal('branch', [['--bogus'], ['--contains'], ['-a']])).toMatch(/--bogus/);
    // git branch --abbrev=x --merged -a: error: option `abbrev' expects a numerical value
    expect(refusal('branch', [['--abbrev', 'x'], ['--merged'], ['-a']])).toMatch(/^--abbrev:/);
    // git tag -nx --points-at -l: error: switch `n' expects a numerical value
    expect(refusal('tag', [['-n', 'x'], ['--points-at'], ['-l']])).toMatch(/^-n:/);
    // git branch --sort=nope --contains -a: error: malformed object name -a
    expect(refusal('branch', [['--sort', 'nope'], ['--contains'], ['-a']])).toMatch(
      /^--contains: Git takes the next word/,
    );
    // git branch -d --contains -a: error: malformed object name -a
    expect(refusal('branch', [['-d'], ['--contains'], ['-a']])).toMatch(
      /^--contains: Git takes the next word/,
    );
    // git branch --end-of-options --contains HEAD: fatal: '--contains' is not a valid branch name
    const afterEnd = refusal('branch', [['--end-of-options'], ['--contains'], { operand: 'HEAD' }]);
    expect(afterEnd).not.toBe('accepted');
    expect(afterEnd).not.toMatch(/Git takes the next word/);
  });
});
