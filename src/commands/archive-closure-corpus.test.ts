import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/archive-closure-corpus.json')>(
  'archive-closure-corpus.json',
);

const LINUX_64 = { longBits: 64, sizeTBits: 64 } as const;

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    // The corpus was recorded on 64-bit Linux; a Windows host would otherwise use its 32-bit long.
    expect(commandArguments('archive', tokens, true, LINUX_64)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

describe('archive completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.tokens, row.argv);
      // Recorded type-git restrictions are refused although Git accepts them.
      if ((result === true) !== (row.valid && !('restriction' in row))) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, ${row.diagnostic}; builder: ${result}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('accepts every argv that Git accepted, including delegated state checks, except recorded restrictions', () => {
    for (const row of corpus.cases.filter(
      (candidate) => candidate.valid && !('restriction' in candidate),
    )) {
      expect(accepts(row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });
});

describe('archive documentation dispatch', () => {
  // Git rewrites a leading --help to `git help --exclude-guides archive ...`, whose own parser
  // refuses the trailing archive options (exit 129), so the archive first pass never runs.
  it('does not report the archive first-pass rule behind a leading --help', () => {
    const run = () =>
      commandArguments('archive', [['--help'], ['--remote', '.'], ['--no-exec']], true);
    expect(run).toThrow(GitArgumentError);
    expect(run).not.toThrow(/cli\.archive\.remote-no-exec/);
    expect(() => commandArguments('archive', [['--remote', '.'], ['--no-exec']], true)).toThrow(
      /cli\.archive\.remote-no-exec/,
    );
  });
});
