import { describe, expect, it } from 'vitest';
import {
  grepOperandProblem,
  grepPatternExpressionProblem,
  grepRevisionWords,
  grepSeparatorProblem,
} from './grep-pattern-expression.js';

describe('grep pattern expression grammar', () => {
  it('accepts the expressions grep.c compiles', () => {
    for (const items of [
      ['pattern'],
      ['pattern', 'pattern'],
      ['pattern', 'and', 'pattern'],
      ['not', 'pattern'],
      ['not', 'not', 'pattern'],
      ['open', 'pattern', 'close'],
      ['open', 'pattern', 'close', 'and', 'not', 'pattern'],
      ['open', 'close'],
    ] as const) {
      expect(grepPatternExpressionProblem(items), items.join(' ')).toBeUndefined();
    }
  });

  it('reports the diagnostic Git dies with', () => {
    expect(grepPatternExpressionProblem(['open', 'pattern'])).toBe(
      'unmatched ( for expression group',
    );
    expect(grepPatternExpressionProblem(['pattern', 'close'])).toBe(
      'incomplete pattern expression group',
    );
    expect(grepPatternExpressionProblem(['and', 'pattern'])).toBe(
      '--and not preceded by pattern expression',
    );
    expect(grepPatternExpressionProblem(['pattern', 'and'])).toBe(
      '--and not followed by pattern expression',
    );
    expect(grepPatternExpressionProblem(['pattern', 'and', 'close'])).toBe(
      '--and not followed by pattern expression',
    );
    expect(grepPatternExpressionProblem(['pattern', 'not'])).toBe(
      '--not not followed by pattern expression',
    );
    expect(grepPatternExpressionProblem(['not', 'and', 'pattern'])).toBe(
      '--not followed by non pattern expression',
    );
    expect(grepPatternExpressionProblem(['pattern', 'and', 'pattern', 'and'])).toBe(
      '--and not followed by pattern expression',
    );
  });

  it('checks the words after the pattern', () => {
    expect(grepOperandProblem(['HEAD', '--', 'file'], false)).toBeUndefined();
    expect(grepOperandProblem(['HEAD', '--', 'file'], true)).toMatch(/revs/);
    expect(grepOperandProblem(['--', 'file'], true)).toBeUndefined();
    expect(grepOperandProblem(['file', ''], false)).toMatch(/empty/);
  });

  it('finds the separator cmd_grep reads after a skipped -- and the pattern', () => {
    expect(grepSeparatorProblem(['--', 'x', '--', 'b'], true, 0)).toMatch(/separator/);
    expect(grepSeparatorProblem(['--', 'x', 'b'], true, 0)).toBeUndefined();
    expect(grepSeparatorProblem(['--', '--', 'b'], true, 0)).toBeUndefined();
    expect(grepSeparatorProblem(['--', 'a', '--'], false, 0)).toBeUndefined();
    expect(grepSeparatorProblem(['x', '--', 'b'], true, undefined)).toMatch(/separator/);
    expect(grepSeparatorProblem(['x', '--', 'b'], true, 1)).toBeUndefined();
  });

  it('takes the pattern from the words as builtin/grep.c does', () => {
    expect(grepRevisionWords(['--', 'a', '--', 'b'], false)).toEqual(['--', 'a', '--', 'b']);
    expect(grepRevisionWords(['--', 'pat', 'a', '--', 'b'], true)).toEqual(['a', '--', 'b']);
    expect(grepRevisionWords(['pat', '--', 'b'], true)).toEqual(['--', 'b']);
    expect(grepRevisionWords([], true)).toEqual([]);
  });
});
