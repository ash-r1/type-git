import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/push-closure-corpus.json')>(
  'push-closure-corpus.json',
);

type Row = (typeof corpus.cases)[number];

/**
 * State refusals that Git reaches before a check the wrapper makes, paired with the wrapper rule
 * that refuses the same argv for the later check: --atomic for a remote group comes before the
 * bulk-mode refspec checks, and from Git 2.56 a <remote>/<ref> repository word comes before the
 * push option newline check. Both refuse.
 */
const EARLIER_STATE_REFUSALS: readonly (readonly [RegExp, RegExp])[] = [
  [/^fatal: --atomic can only be used/, /./],
  [/^fatal: '.*' is not a valid push target$/, /\[cli\.push\.option-newline\]/],
];

/** Whether the strict API accepts a corpus row (checking the serialized argv), or its refusal. */
function accepts(row: Row): true | string {
  try {
    expect(commandArguments('push', row.tokens as never, true)).toEqual(row.argv);
    return true;
  } catch (error) {
    if (error instanceof GitArgumentError) {
      return error.message;
    }
    throw error;
  }
}

describe('push completion closure corpus', () => {
  it('matches every independent Git outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      const result = accepts(row);
      const accepted = result === true;
      // Refusals that depend on configuration, remote state or ref lookup are left to native Git.
      const expected = row.valid || row.state;
      const bothRefuse =
        result !== true &&
        EARLIER_STATE_REFUSALS.some(
          ([native, wrapper]) => native.test(row.diagnostic) && wrapper.test(result),
        );
      if (accepted !== expected && !bothRefuse) {
        mismatches.push(
          `${JSON.stringify(row.argv)}: native=${row.valid}, wrapper=${accepted}, ${row.diagnostic}`,
        );
      }
    }
    expect(mismatches).toEqual([]);
  });
});
