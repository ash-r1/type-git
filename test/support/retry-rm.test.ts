import fs, { rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { withRetry } from './retry-rm.js';

describe('test/support/retry-rm.ts', () => {
  it('gives the named imports the retrying removal', () => {
    expect(rm).toBe(fs.promises.rm);
    expect(String(rm)).toContain('withRetry');
    expect(rmSync).toBe(fs.rmSync);
    expect(String(rmSync)).toContain('withRetry');
  });

  it('adds the retries to a recursive removal that has none', () => {
    expect(withRetry({ recursive: true, force: true })).toEqual({
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
    expect(withRetry({ recursive: true, maxRetries: 2 })).toEqual({ recursive: true, maxRetries: 2 });
    expect(withRetry({ force: true })).toEqual({ force: true });
    expect(withRetry(undefined)).toBeUndefined();
  });
});
