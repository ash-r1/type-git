import { describe, expect, it } from 'vitest';
import { validIdentLine } from './commit-ident.js';
import { parseGitScalar } from './git-scalars.js';

describe('format-patch --from ident line (ident.c:split_ident_line)', () => {
  it('needs a < with a > after it', () => {
    for (const value of ['A <a@example.test>', '<>', 'a<b>', '<a> <b', 'a>b<c>', ' <a>x']) {
      expect(validIdentLine(value), value).toBe(true);
    }
    for (const value of ['', 'bogus', 'A <a', 'a>b', 'a>b<c', '>', '<']) {
      expect(validIdentLine(value), value).toBe(false);
    }
  });

  it('leaves --from without a value and --no-from to Git', () => {
    for (const value of [undefined, true, false]) {
      expect(validIdentLine(value)).toBe(true);
      expect(parseGitScalar('ident-line', value).valid).toBe(true);
    }
    expect(parseGitScalar('ident-line', 'bogus').valid).toBe(false);
  });
});
