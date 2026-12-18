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
    // No ref name component or object name starts with ".", also before ":" or an ancestry suffix.
    for (const word of ['./', '.x', '.~1', '.x:f', '.git']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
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
  it('leaves a word with "@{" to Git', () => {
    // "<name>@{u}" reads branch.<name>.merge, whatever the name is.
    for (const word of ['.x@{u}', '^.x@{u}', 'HEAD..~y@{u}', '~x..b@{u}', '~y@{push}']) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
  });
  it('follows recent Git for describe-like words', () => {
    // Git 2.49 and later read "<tag>-<n>-g<hex>" as describe output only for a valid ref name.
    for (const word of [
      '~x-1-gabcd',
      '^~x-1-gabcd',
      '.x-1-gabcd',
      'HEAD..~x-1-gabcd',
      'x-1-gabcd^-0',
    ]) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    // A range resolves before the "^-" check only when both sides can: get_oid reads "^-" in a
    // side only after ":" or inside "{...}".
    expect(matches(some, { words: ['v1-1-gabcd..HEAD^-0'] })).toBe(true);
    for (const word of ['.x..HEAD:f^-0', 'HEAD^-0..HEAD:f', 'HEAD:a..b^-0', '~1..HEAD:f^-0']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    for (const word of ['HEAD:f^-0..HEAD', 'HEAD..HEAD:f^-0', 'HEAD..HEAD^{/^-0}']) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
    // A side with "@{" reads the branch configuration, whatever its name is; a "{...}" closed
    // before the "^-" no longer covers it.
    for (const word of ['.x@{u}..HEAD^{/2|^-0}', '.x@{upstream}..HEAD', '~y@{push}..HEAD:f^-0']) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
    for (const word of ['.x@{u}^-0..HEAD', 'HEAD..HEAD^{/x}^-0', 'HEAD..HEAD@{1}^-0']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    // "@{upstream}" may replace a name with "^-" through branch.<name>.* ("a^-0@{u}"), and a
    // final "^{...}" peel runs to the closing "}" of the word, even past a "}" in a regex.
    for (const word of [
      'a^-0@{u}..HEAD',
      'a^-0@{u}^@',
      'HEAD^{/[}]|^-0}..HEAD',
      'HEAD^{/[}]|^-0}^@',
      // peel_onion matches "commit}" as a prefix, so "commit}^-0" is still that peel.
      'HEAD^{commit}^-0}..HEAD',
      'HEAD^{commit}^-0}^@',
      'HEAD^{}^-0}..HEAD',
      // get_oid strips "^0" and "~1" before it peels, and peel_onion decides the type later.
      'HEAD^{commit}^-0}^0..HEAD',
      'HEAD^{commit}^-0}~1^@',
      'HEAD^{foo}^-0}..HEAD',
      'HEAD^{/2}^-0^{commit}..HEAD',
      // get_oid reads an "@{...}" date up to the last "}" as well.
      'HEAD@{now}^-0}..HEAD',
      'HEAD@{now}^-0}^@',
    ]) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
    for (const word of [
      'a@{u}^-0..HEAD',
      'a^-0@{u}^-0..HEAD',
      '~a^-0@{u}^-0..HEAD',
      'a^-0@{u}^-0^@',
      'HEAD^{commit}^-0..HEAD',
      'HEAD@{now}^-0..HEAD',
    ]) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
  });
  it('leaves a range to Git only when a ":" or "{" comes before its first ".."', () => {
    for (const word of [':..HEAD', 'HEAD:a..b', 'HEAD@{1}..~1', ':/fix..~1']) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
    for (const word of [
      'HEAD..^{tree}',
      '~1..HEAD:f',
      'HEAD..~1:f',
      '.x..HEAD:f',
      'HEAD...~1^{tree}',
    ]) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    expect(matches(some, { words: ['HEAD..HEAD:f'] })).toBe(false);
  });
  it('checks "^-" apart from the lookup', () => {
    const parent = {
      key: 'words',
      test: 'someFails',
      parser: 'revision-exclude-parent-separated',
    } as const;
    const firstParent = {
      key: 'words',
      test: 'someFails',
      parser: 'revision-exclude-parent',
    } as const;
    expect(matches(parent, { words: ['HEAD', 'HEAD^-0'] })).toBe(true);
    expect(matches(parent, { words: ['~1', '.x', 'HEAD^-1'] })).toBe(false);
    // Without "--" only a word that starts with "^" is a revision for sure.
    expect(matches(firstParent, { words: ['HEAD^-0'] })).toBe(false);
    expect(matches(firstParent, { words: ['^HEAD^-0'] })).toBe(true);
  });
  it('reads "^-<n>" the way strtol_i does', () => {
    for (const word of ['HEAD^-0', 'HEAD^-00', 'HEAD^-1x', 'HEAD^-+', 'HEAD^-1^-1']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    for (const word of ['HEAD^-1..HEAD', '^-0', 'HEAD^--0']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    // strtol_i (Git 2.39 and later) refuses a sign and a number past INT_MAX.
    for (const word of ['HEAD^-2147483648', 'HEAD^-99999999999', 'HEAD^-4294967297', 'HEAD^--1']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    // The base of a final "^@" or "^!" is looked up first, and a ref can be named "-1".
    for (const word of ['^-1^!', '^-1^@', '^-foo^@', 'HEAD^{/2|^-0}^@', ':/2|^-0^@']) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
    // A base with a "^-" suffix never resolves, so Git checks "^-" on the whole word.
    for (const word of ['HEAD^-0^@', 'HEAD^-1^@', 'HEAD^-1^!', 'HEAD^-^@', 'HEAD^{/x}^-0^@']) {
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
    for (const word of [':/a^-0..HEAD', ':/a^-0^@']) {
      expect(matches(some, { words: [word] }), word).toBe(false);
    }
    // "@{1}" closes its braces, so the "^-" after it is a suffix again.
    expect(matches(some, { words: ['HEAD@{1}^-^!'] })).toBe(true);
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
    for (const word of [':/a^-0', 'HEAD@{1}^-0^!']) {
      expect(matches(some, { words: [word] }), word).toBe(true);
    }
    expect(matches(first, { words: ['HEAD^-0'] })).toBe(false);
    expect(matches(first, { words: ['^HEAD^-0'] })).toBe(true);
  });
});
