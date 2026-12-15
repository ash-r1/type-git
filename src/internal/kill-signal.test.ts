import { describe, expect, it, vi } from 'vitest';
import {
  ABORTED_OUTPUT_GRACE_MS,
  outputUntilAbortedExit,
  settleWithinAbortGrace,
  untilAbortGrace,
} from './kill-signal.js';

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

describe('outputUntilAbortedExit', () => {
  const never = new Promise<never>(() => undefined);
  const deferred = (): [Promise<void>, () => void] => {
    let resolve: () => void = () => undefined;
    const promise = new Promise<void>((r) => {
      resolve = r;
    });
    return [promise, resolve];
  };

  it('waits for the output without an abort', async () => {
    const output = new Promise<string>((resolve) => setTimeout(() => resolve('out'), 300));
    await expect(outputUntilAbortedExit(output, Promise.resolve(0), never, 'x')).resolves.toBe(
      'out',
    );
  });

  it('keeps waiting after an abort while the process has not exited', async () => {
    const output = new Promise<string>((resolve) => setTimeout(() => resolve('out'), 300));
    await expect(outputUntilAbortedExit(output, never, Promise.resolve(), 'x')).resolves.toBe(
      'out',
    );
  });

  it('gives up shortly after the exit of an aborted process', async () => {
    const [exited, exit] = deferred();
    setTimeout(exit, 50);
    const started = Date.now();
    const result = await outputUntilAbortedExit(never, exited, Promise.resolve(), 'x');
    expect(result).toBe('x');
    expect(Date.now() - started).toBeGreaterThanOrEqual(50 + ABORTED_OUTPUT_GRACE_MS - 5);
  });

  it('gives up shortly after an abort that comes after the exit', async () => {
    const [abortSeen, abort] = deferred();
    setTimeout(abort, 50);
    const started = Date.now();
    const result = await outputUntilAbortedExit(never, Promise.resolve(0), abortSeen, 'x');
    expect(result).toBe('x');
    expect(Date.now() - started).toBeGreaterThanOrEqual(50 + ABORTED_OUTPUT_GRACE_MS - 5);
  });

  it('returns the output that ends within the grace period', async () => {
    const output = new Promise<string>((resolve) => setTimeout(() => resolve('out'), 20));
    await expect(
      outputUntilAbortedExit(output, Promise.resolve(0), Promise.resolve(), 'x'),
    ).resolves.toBe('out');
  });

  it('waits for the output when the exit cannot be observed', async () => {
    const output = new Promise<string>((resolve) => setTimeout(() => resolve('out'), 300));
    const exited = Promise.reject(new Error('lost'));
    await expect(outputUntilAbortedExit(output, exited, Promise.resolve(), 'x')).resolves.toBe(
      'out',
    );
  });

  it('leaves no timer behind when the output ends first', async () => {
    vi.useFakeTimers();
    try {
      const [exited, exit] = deferred();
      const result = outputUntilAbortedExit(Promise.resolve('out'), exited, Promise.resolve(), 'x');
      await expect(result).resolves.toBe('out');
      // The exit is seen only after the call has returned.
      exit();
      await vi.advanceTimersByTimeAsync(0);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears the grace timer when the output ends within it', async () => {
    vi.useFakeTimers();
    try {
      const [output, finish] = deferred();
      const result = outputUntilAbortedExit(
        output.then(() => 'out'),
        Promise.resolve(0),
        Promise.resolve(),
        'x',
      );
      await vi.advanceTimersByTimeAsync(0);
      // The exit and the abort have started the grace timer.
      expect(vi.getTimerCount()).toBe(1);
      finish();
      await expect(result).resolves.toBe('out');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
