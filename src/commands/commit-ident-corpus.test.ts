import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { validateInput } from '../core/option-rules.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/commit-ident-corpus.json')>(
  'commit-ident-corpus.json',
);

type Row = (typeof corpus.cases)[number];

/** Whether the strict API accepts a corpus row, checking the serialized argv when it does. */
function accepts(row: Row): boolean {
  try {
    expect(commandArguments('commit', row.tokens as never, true)).toEqual(row.argv);
    return true;
  } catch (error) {
    if (error instanceof GitArgumentError) {
      return false;
    }
    throw error;
  }
}

/** The --author or --date value of a row. */
const value = (row: Row): [string, string] => {
  const token = row.tokens.find(
    (word) => Array.isArray(word) && (word[0] === '--author' || word[0] === '--date'),
  ) as string[];
  return [token[0] as string, token[1] as string];
};

describe('commit author and date corpus', () => {
  it('matches every independent Git 2.55.0 outcome in the strict API', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      // Nicknames resolve against existing authors; approxidate results against the clock.
      const expected = row.valid || row.state || row.environment;
      if (accepts(row) !== expected) {
        mismatches.push(`${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('matches the same outcomes in the repo.commit input rules', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      const [option, text] = value(row);
      // repo.commit skips an empty author or date instead of passing it to Git.
      // repo.commit refuses dryRun itself (commit.unsupported), so dry-run rows only witness the
      // strict API.
      if (text === '' || row.argv.includes('--dry-run')) {
        continue;
      }
      const opts = {
        message: 'msg',
        allowEmpty: true,
        dryRun: row.argv.includes('--dry-run'),
        ...(option === '--author' ? { author: text } : { date: text }),
      };
      let accepted = true;
      try {
        validateInput('commitPaths', opts, 'commit');
      } catch (error) {
        if (!(error instanceof GitArgumentError)) {
          throw error;
        }
        accepted = false;
      }
      if (accepted !== (row.valid || row.state || row.environment)) {
        mismatches.push(`${JSON.stringify(opts)}: native=${row.valid}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts a Date in repo.commit', () => {
    expect(() =>
      validateInput('commitPaths', { date: new Date(0), message: 'msg' }, 'commit'),
    ).not.toThrow();
    expect(() =>
      validateInput('commitPaths', { date: new Date(Number.NaN), message: 'msg' }, 'commit'),
    ).toThrow('[commit.date]');
  });

  it('refuses digit-free dates where no word after never touches, which yield seconds before 1973', () => {
    for (const date of [
      'never',
      'NEVER',
      'jan never',
      'today never',
      'last never',
      'never friday',
    ]) {
      expect(() => commandArguments('commit', [['--date', date]], true), date).toThrow(
        '[cli.commit.date]',
      );
    }
    expect(commandArguments('commit', [['--date', 'nevers jan']], true)).toEqual([
      'commit',
      '--date=nevers jan',
    ]);
    // Repeated moves after never can wrap the year past 1973, depending on the clock, so Git decides.
    for (const wrapped of [
      `never ${Array(8).fill('ten years').join(' ')}`,
      `never${' jan yesterday'.repeat(71)}`,
      'never today',
    ]) {
      expect(commandArguments('commit', [['--date', wrapped]], true)).toEqual([
        'commit',
        `--date=${wrapped}`,
      ]);
    }
  });
});
