import { describe, expect, it } from 'vitest';
import { matches } from './model.js';

describe('someFails predicate', () => {
  const some = { key: 'words', test: 'someFails', parser: 'revision-base-separated' } as const;
  const first = { key: 'words', test: 'someFails', parser: 'revision-base' } as const;
  it('finds a word that never resolves', () => {
    expect(matches(some, { words: ['HEAD', '~1'] })).toBe(true);
    expect(matches(some, { words: [':'] })).toBe(true);
    expect(matches(some, { words: ['^^', 'HEAD'] })).toBe(true);
    expect(matches(some, { words: ['HEAD', 'main', 'HEAD:f'] })).toBe(false);
    // An empty word and a lone "^" have predicates of their own.
    expect(matches(some, { words: ['', '^'] })).toBe(false);
    expect(matches(some, { words: [] })).toBe(false);
    expect(matches(some, {})).toBe(false);
    expect(matches(some, { words: 'HEAD' })).toBe(false);
  });
  it('follows the selected parser', () => {
    // Before "--" only a word that starts with "^" must be a revision.
    expect(matches(first, { words: ['~1'] })).toBe(false);
    expect(matches(first, { words: ['HEAD', '^:'] })).toBe(true);
  });
});
