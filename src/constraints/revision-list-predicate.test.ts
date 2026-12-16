import { describe, expect, it } from 'vitest';
import { matches } from './model.js';

describe('someFails predicate', () => {
  const some = { key: 'words', test: 'someFails', parser: 'revision-base-separated' } as const;
  const first = { key: 'words', test: 'someFails', parser: 'revision-base' } as const;
  it('finds a word that never resolves', () => {
    expect(matches(some, { words: ['HEAD', '~1'] })).toBe(true);
    expect(matches(some, { words: [':'] })).toBe(true);
    expect(matches(some, { words: ['^^', 'HEAD'] })).toBe(true);
    expect(matches(some, { words: ['HEAD', '.'] })).toBe(true);
    expect(matches(some, { words: ['./', '.x'] })).toBe(false);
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
    expect(matches(first, { words: ['.'] })).toBe(false);
    expect(matches(first, { words: ['^.'] })).toBe(true);
  });
  it('reads "^-<n>" the way strtol_i does', () => {
    for (const word of ['HEAD^-0', 'HEAD^-00', 'HEAD^--1', 'HEAD^-1x', 'HEAD^-+', 'HEAD^-1^-1']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    for (const word of ['HEAD^-2147483648', 'HEAD^-99999999999', 'HEAD^-1..HEAD', '^-0']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    for (const word of [
      'HEAD^-',
      'HEAD^-1',
      'HEAD^-+1',
      'HEAD^- \t2',
      'HEAD^-\n\v\f\r3',
      'HEAD^-0002147483647',
    ]) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
    // A word with ":" or "{" can resolve as a range or as the base of "^@" or "^!" first.
    for (const word of [':/a^-0..HEAD', ':/a^-0^@', 'HEAD@{1}^-^!']) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
    // Git reads only the first "^@" or "^!", so an earlier one leaves the whole word to "^-".
    for (const word of [
      ':/a^@b^-0^@',
      ':/a^!b^-1^!',
      ':/a^!b^-0',
      'HEAD@{1}^@^-x^@',
      ':/a^-0^@^!',
      ':/a^-0^^!',
    ]) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    for (const word of [':/a^@b^-1', ':/a^-0^!^@', ':/a^-0^^@']) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
    // Git checks the base of "^!" for "^-" when that base resolves.
    for (const word of [':/a^-0', 'HEAD@{1}^-0^!', 'HEAD^-4294967297']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    expect(matches(first, { words: ['HEAD^-0'] })).toBe(false);
    expect(matches(first, { words: ['^HEAD^-0'] })).toBe(true);
  });
});
