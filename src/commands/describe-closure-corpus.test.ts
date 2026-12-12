import { describe, expect, it } from 'vitest';
import { readJsonFixture } from '../../test/support/json-fixture.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const corpus = readJsonFixture<typeof import('../../test/fixtures/describe-closure-corpus.json')>(
  'describe-closure-corpus.json',
);

const LINUX_64 = { longBits: 64, sizeTBits: 64 } as const;

/** Run the strict builder and report acceptance, keeping serialization in the comparison. */
function accepts(tokens: unknown[], argv: string[]): boolean | string {
  try {
    // The corpus was recorded on 64-bit Linux; a Windows host would otherwise use its 32-bit long.
    expect(commandArguments('describe', tokens, true, LINUX_64)).toEqual(argv);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return String(error.message);
  }
}

type Token = readonly string[] | { operand: string };

/**
 * Whether --contains is in effect and an operand starts with '-' (other than a lone '-'):
 * describe then hands that word to name-rev without a separator, which reads it as an option.
 * Decided here from the tokens, independently of the builder's rule.
 */
function optionWordForNameRev(tokens: readonly Token[]): boolean {
  let contains = false;
  for (const token of tokens) {
    if (!Array.isArray(token)) {
      continue;
    }
    if (token[0] === '--contains') {
      contains = true;
    }
    if (token[0] === '--no-contains') {
      contains = false;
    }
  }
  return (
    contains &&
    tokens.some(
      (token) => !Array.isArray(token) && token.operand.startsWith('-') && token.operand !== '-',
    )
  );
}

describe('describe completion closure corpus', () => {
  it('matches every argv-decided Git 2.55.0 outcome and preserves serialized argv', () => {
    const mismatches: string[] = [];
    for (const row of corpus.cases) {
      if (row.delegated) {
        continue;
      }
      const result = accepts(row.tokens, row.argv);
      // type-git restriction: name-rev would read the operand as an option, so the builder
      // refuses it although Git may accept the reinterpreted argv.
      if (optionWordForNameRev(row.tokens as Token[])) {
        if (
          typeof result !== 'string' ||
          !result.includes('wrapper.describe.contains-option-word')
        ) {
          mismatches.push(`${JSON.stringify(row.argv)}: expected the name-rev option refusal`);
        }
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
    for (const row of corpus.cases.filter(
      (candidate) => candidate.valid && !optionWordForNameRev(candidate.tokens as Token[]),
    )) {
      expect(accepts(row.tokens, row.argv), JSON.stringify(row.argv)).toBe(true);
    }
  });

  it('refuses dash-prefixed operands only while --contains is in effect', () => {
    expect(
      accepts(
        [['--contains'], ['--'], { operand: '--all' }],
        ['describe', '--contains', '--', '--all'],
      ),
    ).toMatch(/contains-option-word/);
    expect(
      accepts([['--contains'], ['--'], { operand: '-' }], ['describe', '--contains', '--', '-']),
    ).toBe(true);
    expect(
      accepts(
        [['--contains'], ['--no-contains'], ['--'], { operand: '--all' }],
        ['describe', '--contains', '--no-contains', '--', '--all'],
      ),
    ).toBe(true);
  });
});
