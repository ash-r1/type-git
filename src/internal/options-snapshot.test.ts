import { describe, expect, it } from 'vitest';
import { optionKeys, snapshotOptions } from './options-snapshot.js';

type Opts = {
  since?: Date;
  init?: boolean;
  jobs?: number;
  paths?: string[];
  signal?: AbortSignal;
  onProgress?: () => void;
};
const KEYS = optionKeys<Opts>({
  since: true,
  init: true,
  jobs: true,
  paths: true,
  signal: true,
  onProgress: true,
});

describe('snapshotOptions', () => {
  it('returns undefined and null unchanged', () => {
    expect(snapshotOptions<Opts>(undefined, KEYS)).toBeUndefined();
    expect(snapshotOptions<Opts>(null as unknown as Opts, KEYS)).toBeNull();
  });

  it('reads each listed key once, including getters and inherited properties', () => {
    let reads = 0;
    class WithGetter {
      public get init(): boolean {
        reads++;
        return true;
      }
      public onProgress(): void {
        // A callback provided as a class method.
      }
    }
    const fromClass = snapshotOptions<Opts>(new WithGetter(), KEYS);
    expect(fromClass?.init).toBe(true);
    expect(typeof fromClass?.onProgress).toBe('function');
    expect(reads).toBe(1);

    const inherited = Object.create({ jobs: 3, init: true }) as Opts;
    inherited.init = false;
    expect(snapshotOptions(inherited, KEYS)).toEqual({ init: false, jobs: 3 });
  });

  it('reads only the listed keys', () => {
    const options = {
      init: true,
      get other(): never {
        throw new Error('not an option');
      },
    };
    expect(snapshotOptions(options as Opts, KEYS)).toEqual({ init: true });
  });

  it('copies arrays and keeps signals and callbacks as they are', () => {
    const signal = new AbortController().signal;
    const paths = ['a'];
    const copy = snapshotOptions<Opts>({ paths, signal }, KEYS);
    paths.push('b');
    expect(copy?.paths).toEqual(['a']);
    expect(copy?.signal).toBe(signal);
  });

  it('ignores a __proto__ key from parsed JSON', () => {
    const parsed = JSON.parse('{"__proto__":{"jobs":0},"init":true}') as Opts;
    const copy = snapshotOptions(parsed, KEYS);
    expect(copy?.jobs).toBeUndefined();
    expect(copy?.init).toBe(true);
  });

  it('copies dates', () => {
    const since = new Date('2026-01-01T00:00:00Z');
    const copy = snapshotOptions<Opts>({ since }, KEYS);
    since.setTime(0);
    expect(copy?.since?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('copies the time a date holds, not what an overridden getTime returns', () => {
    class OddDate extends Date {
      public override getTime(): number {
        return 0;
      }
    }
    const copy = snapshotOptions<Opts>({ since: new OddDate('2026-01-01T00:00:00Z') }, KEYS);
    expect(copy?.since?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });
});
