import { describe, expect, it } from 'vitest';
import { sparseConeDirectoryWord } from './sparse-checkout.js';

describe('sparse-checkout cone directory words', () => {
  it('refuses words with any of *?[] (Git 2.55.0 sanitize_paths strpbrk)', () => {
    for (const value of ['*', 'd*r', 'd?r', '[d]', 'd]', 'a/b[', '?']) {
      expect(sparseConeDirectoryWord(value), value).toBe(false);
    }
  });

  it('leaves other words, including / and ! prefixes that depend on the working directory, to Git', () => {
    for (const value of ['dir', 'a/b', '', '/dir', '!dir', 'a\\b', '..', ' d ', undefined]) {
      expect(sparseConeDirectoryWord(value), String(value)).toBe(true);
    }
  });

  it('leaves words with a .. component to Git, which may normalize the glob away from a subdirectory', () => {
    for (const value of ['gone*/..', '../d*r', 'a/[b]/../c', '..', 'gone*\\..', '..\\d*r']) {
      expect(sparseConeDirectoryWord(value), value).toBe(true);
    }
    for (const value of ['d*r/...', 'a..*', '..x*', 'd*r\\...']) {
      expect(sparseConeDirectoryWord(value), value).toBe(false);
    }
  });
});
