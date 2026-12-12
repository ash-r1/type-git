import { describe, expect, it } from 'vitest';
import { matches } from './model.js';

describe('firstFails and someFails predicates', () => {
  const first = { key: 'words', test: 'firstFails', parser: 'revision-base' } as const;
  const some = { key: 'words', test: 'someFails', parser: 'revision-base-separated' } as const;
  it('tests only the first word with the revision-base parser', () => {
    expect(matches(first, { words: ['^^'] })).toBe(true);
    expect(matches(first, { words: ['^:', 'HEAD'] })).toBe(true);
    expect(matches(first, { words: ['HEAD', '^^'] })).toBe(false);
    // Without "--" a first word that does not start with "^" may be a path.
    expect(matches(first, { words: ['~1'] })).toBe(false);
    // An empty word and a lone "^" have predicates of their own.
    expect(matches(first, { words: [''] })).toBe(false);
    expect(matches(first, { words: ['^'] })).toBe(false);
    expect(matches(first, { words: [] })).toBe(false);
    expect(matches(first, {})).toBe(false);
  });
  it('tests every word with the separated parser', () => {
    expect(matches(some, { words: ['HEAD', '~1'] })).toBe(true);
    expect(matches(some, { words: [':'] })).toBe(true);
    expect(matches(some, { words: ['HEAD', 'main'] })).toBe(false);
    expect(matches(some, { words: [] })).toBe(false);
    expect(matches(some, { words: 'HEAD' })).toBe(false);
  });
});
