import { describe, expect, it } from 'vitest';
import { COMMAND_CONSTRAINTS } from './commands.js';
import { INPUT_CONSTRAINTS } from './inputs.js';
import { type Constraint, checkGitScalar, type ScalarContext } from './model.js';
import { checkTypedScalar } from './typed-scalars.js';

/** Every scalar parser that the typed (main-entry) option constraints reference. */
function typedParsers(): unknown[] {
  const rules: Constraint[] = [
    ...Object.values(COMMAND_CONSTRAINTS).flat(),
    ...Object.values(INPUT_CONSTRAINTS).flat(),
  ] as Constraint[];
  const seen = new Map<string, unknown>();
  for (const rule of rules) {
    if (rule.kind === 'scalar' || rule.kind === 'eachScalar') {
      seen.set(JSON.stringify(rule.parser), rule.parser);
    }
  }
  return [...seen.values()];
}

const UNSUPPORTED = /unsupported parser/;

const VALUES: unknown[] = [
  undefined,
  null,
  true,
  false,
  0,
  1,
  -1,
  2,
  4,
  2147483647,
  2147483648,
  -2147483649,
  9007199254740991,
  1.5,
  Number.NaN,
  0n,
  '',
  ' ',
  '0',
  '1',
  '-1',
  '+3',
  ' 7',
  '0x10',
  '12abc',
  'abc',
  'origin',
  'main',
  'HEAD',
  'refs/heads/main',
  'main:refs/heads/x',
  '+main:main',
  ':refs/heads/gone',
  'tag',
  '-x',
  '--force',
  'a..b',
  'a b',
  'a\nb',
  'a\0b',
  'blob:none',
  'blob:limit=1k',
  'tree:0',
  'combine:blob:none+tree:1',
  'blob:limit=0b1',
  'blob:limit=-1',
  'tree:k',
  'blob:limit=4294967296',
  'blob:limit=4g',
  'combine:blob:none++tree:1',
  'combine:sparse:oid=\u00e9',
  'object:type=blob',
  '4294967296',
  'sparse:oid=HEAD:x',
  'auto',
  'A U Thor <author@example.com>',
  'A U Thor',
  '<a@b>',
  '2005-04-07T22:13:13',
  '@1112911993 +0000',
  'yesterday',
  'not a date at all',
  'amend:HEAD',
  'reword:HEAD',
  'HEAD~1',
  new Date(0),
  new Date(Number.NaN),
  ['tag', 'v1'],
  ['main', 'refs/heads/x'],
  ['main'],
  [],
  [''],
  ['-x'],
  { toString: () => 'x' },
];

const CONTEXTS: (ScalarContext | undefined)[] = [
  undefined,
  { longBits: 32, sizeTBits: 32 },
  { longBits: 64, sizeTBits: 64, binaryIntegers: false, negativeMagnitudes: true },
  { unsignedChar: false, combineEmptyComponents: false, depthAtoiBits: 32 },
  { decimalCallbacks: { 'revision-count': 'legacy', 'unified-context': 'legacy' } },
  { compoundNegatedOverflow: true },
];

describe('checkTypedScalar', () => {
  it('covers every parser of the typed option constraints', () => {
    const parsers = typedParsers();
    expect(parsers.length).toBeGreaterThan(0);
    for (const parser of parsers) {
      expect(() => checkTypedScalar(parser as never, undefined)).not.toThrow();
    }
  });

  it('agrees with the full Git scalar parser for every typed parser, value and context', () => {
    for (const parser of typedParsers()) {
      for (const context of CONTEXTS) {
        for (const value of VALUES) {
          const expected = checkGitScalar(parser as never, value, context);
          const actual = checkTypedScalar(parser as never, value, context);
          expect({ parser, value, context, valid: actual }).toEqual({
            parser,
            value,
            context,
            valid: expected,
          });
        }
      }
    }
  });

  it('rejects parsers outside the typed set instead of accepting them', () => {
    expect(() => checkTypedScalar('blame-line-range', '1,2')).toThrow(UNSUPPORTED);
  });
});
