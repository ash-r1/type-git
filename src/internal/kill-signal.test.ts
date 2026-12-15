import { describe, expect, it } from 'vitest';
import { ABORTED_OUTPUT_GRACE_MS, settleWithinAbortGrace, untilAbortGrace } from './kill-signal.js';

describe('settleWithinAbortGrace', () => {
  it('resolves with the settled value', async () => {
    await expect(settleWithinAbortGrace(Promise.resolve('done'), 'fallback')).resolves.toBe('done');
  });

  it('resolves with the fallback when the work never settles', async () => {
    const started = Date.now();
    const result = await settleWithinAbortGrace(new Promise<string>(() => undefined), 'fallback');
    expect(result).toBe('fallback');
    expect(Date.now() - started).toBeGreaterThanOrEqual(ABORTED_OUTPUT_GRACE_MS - 5);
  });

  it('passes a rejection through', async () => {
    await expect(
      settleWithinAbortGrace(Promise.reject(new Error('x')), 'fallback'),
    ).rejects.toThrow('x');
  });
});

describe('untilAbortGrace', () => {
  it('waits for the work without an abort', async () => {
    const work = new Promise<string>((resolve) => setTimeout(() => resolve('done'), 300));
    await expect(untilAbortGrace(work, new Promise<void>(() => undefined), 'x')).resolves.toBe(
      'done',
    );
  });

  it('gives up shortly after an abort that comes while it waits', async () => {
    let abort: () => void = () => undefined;
    const abortSeen = new Promise<void>((resolve) => {
      abort = resolve;
    });
    setTimeout(() => abort(), 50);
    const started = Date.now();
    const result = await untilAbortGrace(new Promise<string>(() => undefined), abortSeen, 'x');
    expect(result).toBe('x');
    expect(Date.now() - started).toBeGreaterThanOrEqual(50 + ABORTED_OUTPUT_GRACE_MS - 5);
  });
});
