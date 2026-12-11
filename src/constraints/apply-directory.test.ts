import { describe, expect, it } from 'vitest';
import { normalizablePath } from './apply-directory.js';

describe('apply --directory normalization (Git 2.55.0 normalize_path_copy_len)', () => {
  it('refuses paths whose .. climbs above their start', () => {
    for (const value of ['..', '../x', 'a/../..', '/..', './..', 'a//..//..', '/a/../..']) {
      expect(normalizablePath(value), value).toBe(false);
    }
  });

  it('accepts other paths, including empty, . and ... components', () => {
    for (const value of ['sub', '', '.', 'a/..', '/a/../b', '...', '.a/..', 'a/./b/', '//x']) {
      expect(normalizablePath(value), value).toBe(true);
    }
  });

  it('leaves values with a backslash to Git, which splits at it on Windows', () => {
    for (const value of ['a\\b/../..', '..\\x', 'a\\..']) {
      expect(normalizablePath(value), value).toBe(true);
    }
  });
});
