import { describe, expect, it } from 'vitest';
import { parseGitScalar } from './git-scalars.js';

describe('bisect start terms (Git 2.55.0 check_term_format)', () => {
  it('accepts terms whose refs/bisect/<term> is a valid refname', () => {
    for (const value of ['fixed', 'a/b', 'x-y', '-x', 'a.b', 'café']) {
      expect(parseGitScalar('bisect-term', value).valid, value).toBe(true);
    }
  });

  it('refuses empty terms and refname-invalid components', () => {
    for (const value of [
      '',
      'a..b',
      'x.lock',
      '.x',
      'a b',
      'x/',
      'a@{b',
      'a~b',
      'a:b',
      'a?b',
      'a*b',
      'a[b',
      'a\\b',
      'a//b',
    ]) {
      expect(parseGitScalar('bisect-term', value).valid, value).toBe(false);
    }
  });
});
