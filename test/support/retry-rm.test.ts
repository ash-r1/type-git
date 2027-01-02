import fs, { rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

describe('test/support/retry-rm.ts', () => {
  it('gives the named imports the retrying removal', () => {
    expect(rm).toBe(fs.promises.rm);
    expect(String(rm)).toContain('withRetry');
    expect(rmSync).toBe(fs.rmSync);
    expect(String(rmSync)).toContain('withRetry');
  });
});
