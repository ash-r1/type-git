/**
 * Removing the destination of an aborted clone or init while it cannot be removed yet.
 */

import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { NodeFsAdapter } from '../adapters/node/fs.js';
import type { ExecAdapter, FsAdapter, SpawnOptions } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import { GitError } from '../core/types.js';
import { removeAbortedDestination } from './aborted-destination.js';

function busy(): Error {
  return Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
}

/** An FsAdapter whose deleteDirectory fails `failures` times, with `error`, before it works. */
function flakyFs(
  failures: number,
  error: () => Error = busy,
): { fs: FsAdapter; calls: () => number } {
  const inner = new NodeFsAdapter();
  let calls = 0;
  const fs = new Proxy(inner, {
    get(target, property, receiver): unknown {
      if (property === 'deleteDirectory') {
        return async (path: string): Promise<void> => {
          calls += 1;
          if (calls <= failures) {
            throw error();
          }
          await inner.deleteDirectory(path);
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { fs, calls: () => calls };
}

describe('removeAbortedDestination', () => {
  it('retries until the removal works', async () => {
    const { fs, calls } = flakyFs(2);
    const waits: number[] = [];
    const dir = await mkdtemp(join(tmpdir(), 'type-git-aborted-destination-'));
    await removeAbortedDestination(fs, dir, async (ms) => {
      waits.push(ms);
    });
    expect(calls()).toBe(3);
    expect(waits).toEqual([100, 200]);
    expect(await fs.exists(dir)).toBe(false);
  });

  it('gives up silently after about three seconds of failures', async () => {
    const { fs, calls } = flakyFs(Number.POSITIVE_INFINITY);
    const waits: number[] = [];
    await removeAbortedDestination(fs, join(tmpdir(), 'type-git-never-removed'), async (ms) => {
      waits.push(ms);
    });
    expect(calls()).toBe(6);
    expect(waits).toEqual([100, 200, 400, 800, 1600]);
  });

  it('does not retry an error that waiting does not cure', async () => {
    const { fs, calls } = flakyFs(Number.POSITIVE_INFINITY, () =>
      Object.assign(new Error('EROFS: read-only file system'), { code: 'EROFS' }),
    );
    const waits: number[] = [];
    await removeAbortedDestination(fs, join(tmpdir(), 'type-git-never-removed'), async (ms) => {
      waits.push(ms);
    });
    expect(calls()).toBe(1);
    expect(waits).toEqual([]);
  });

  it("retries Deno's Busy error, which has no code", async () => {
    const { fs, calls } = flakyFs(1, () =>
      Object.assign(new Error('os error 32'), { name: 'Busy' }),
    );
    const dir = await mkdtemp(join(tmpdir(), 'type-git-aborted-destination-'));
    await removeAbortedDestination(fs, dir, async () => undefined);
    expect(calls()).toBe(2);
    expect(await fs.exists(dir)).toBe(false);
  });
});

describe('clone and init aborted while the destination is busy', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'type-git-aborted-busy-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /**
   * A context whose Git "runs" by creating the destination and is then aborted, and whose first
   * `failures` removals fail as they do on Windows while Git's descendants hold files open.
   */
  function abortingContext(controller: AbortController, destination: string, failures = 1) {
    const { fs, calls } = flakyFs(failures);
    const exec: ExecAdapter = {
      getCapabilities: () => ({
        canSpawnProcess: true,
        canReadEnv: true,
        canWriteTemp: true,
        supportsAbortSignal: true,
        supportsKillSignal: true,
        runtime: 'node',
      }),
      spawn: async (_options: SpawnOptions) => {
        await mkdir(join(destination, '.git', 'modules', 'sub'), { recursive: true });
        controller.abort();
        return { stdout: '', stderr: '', exitCode: -1, aborted: true };
      },
    };
    const ctx: GitContext = { runtime: { exec, fs } };
    return { ctx, calls };
  }

  it('clone rejects with Aborted and removes the destination once it can', async () => {
    const destination = join(dir, 'clone');
    const controller = new AbortController();
    const { ctx, calls } = abortingContext(controller, destination);
    const error = await tg
      .clone(ctx, 'https://example.invalid/repo.git', destination, { signal: controller.signal })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('Aborted');
    expect(calls()).toBe(2);
    expect(await new NodeFsAdapter().exists(destination)).toBe(false);
  });

  it('clone still rejects with Aborted when the destination cannot be removed', async () => {
    const destination = join(dir, 'clone-kept');
    const controller = new AbortController();
    const { ctx, calls } = abortingContext(controller, destination, Number.POSITIVE_INFINITY);
    // The waits add up to 3.1 seconds of real time.
    const error = await tg
      .clone(ctx, 'https://example.invalid/repo.git', destination, { signal: controller.signal })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('Aborted');
    expect(calls()).toBe(6);
    expect(await new NodeFsAdapter().exists(destination)).toBe(true);
  }, 15_000);

  it('init rejects with Aborted and removes the destination once it can', async () => {
    const destination = join(dir, 'init');
    const controller = new AbortController();
    const { ctx, calls } = abortingContext(controller, destination);
    const error = await tg
      .init(ctx, destination, { signal: controller.signal })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('Aborted');
    expect(calls()).toBe(2);
    expect(await new NodeFsAdapter().exists(destination)).toBe(false);
  });
});
