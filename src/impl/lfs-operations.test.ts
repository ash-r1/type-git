/**
 * Tests for the LFS operation functions
 */

import { describe, expect, it, vi } from 'vitest';
import * as tg from '../../test/support/api.js';
import type { RuntimeAdapters, SpawnResult } from '../core/adapters.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

// Mock adapters for testing
function createMockAdapters(spawnResults?: Partial<SpawnResult>[]): RuntimeAdapters {
  let callIndex = 0;
  return {
    exec: {
      getCapabilities: () => ({
        canSpawnProcess: true,
        canReadEnv: true,
        canWriteTemp: true,
        supportsAbortSignal: true,
        supportsKillSignal: true,
        runtime: 'node' as const,
      }),
      spawn: vi.fn().mockImplementation(() => {
        const result = spawnResults?.[callIndex] ?? {
          stdout: '',
          stderr: '',
          exitCode: 0,
          aborted: false,
        };
        callIndex++;
        return {
          stdout: '',
          stderr: '',
          exitCode: 0,
          aborted: false,
          ...result,
        };
      }),
    },
    fs: {
      createTempFile: vi.fn().mockResolvedValue('/tmp/type-git-lfs-123/temp'),
      tail: vi.fn().mockResolvedValue(undefined),
      deleteFile: vi.fn().mockResolvedValue(undefined),
      deleteDirectory: vi.fn().mockResolvedValue(undefined),
      exists: vi.fn().mockResolvedValue(true),
      writeFile: vi.fn().mockResolvedValue(undefined),
    },
  };
}

describe('lfsPush', () => {
  it('reads the dry-run list of Git LFS 2.13 and 3.x, whatever word it prints for push', async () => {
    const stdout =
      'push aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa => big.bin\n' +
      'pousser bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb => dir => x/with space.bin\n' +
      `push cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc => a\u2028b\u2029c\rd.bin\n` +
      'Locking support detected on remote "origin".\n';
    const adapters = createMockAdapters([{ stdout }, { stdout }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    expect(await tg.lfsPush(repo, { dryRun: true })).toEqual([
      { oid: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', path: 'big.bin' },
      {
        oid: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        path: 'dir => x/with space.bin',
      },
      // Only a line feed ends a line, not U+2028, U+2029 or a carriage return.
      { oid: 'c'.repeat(64), path: 'a\u2028b\u2029c\rd.bin' },
    ]);
    // Without dryRun Git LFS lists nothing, so there is no list to return.
    expect(await tg.lfsPush(repo)).toBeUndefined();
  });

  it.each([false, true])('pushes OIDs with stdin=%s', async (stdin) => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    const oids = ['a'.repeat(64), 'b'.repeat(64)];
    await tg.lfsPush(repo, { objectId: oids, stdin });
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: [
          'git',
          '-C',
          '/repo',
          'lfs',
          'push',
          '--object-id',
          'origin',
          ...(stdin ? ['--stdin'] : oids),
        ],
        stdin: stdin ? `${oids.join('\n')}\n` : undefined,
      }),
      undefined,
    );
  });

  it('supports a single OID, a custom remote, and dry run', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsPush(repo, {
      objectId: 'a'.repeat(64),
      stdin: true,
      remote: 'upstream',
      dryRun: true,
    });
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: [
          'git',
          '-C',
          '/repo',
          'lfs',
          'push',
          '--dry-run',
          '--object-id',
          'upstream',
          '--stdin',
        ],
        stdin: `${'a'.repeat(64)}\n`,
      }),
      undefined,
    );
  });

  it.each([undefined, false])('rejects an empty OID list with stdin=%s', async (stdin) => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsPush(repo, { objectId: [], stdin })).rejects.toThrow(
      new TypeError('lfsPush with objectId requires at least one OID unless stdin is enabled'),
    );
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });

  it('sends EOF for an empty OID list without falling back to --all', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsPush(repo, { objectId: [], stdin: true });
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: ['git', '-C', '/repo', 'lfs', 'push', '--object-id', 'origin', '--stdin'],
        stdin: '',
      }),
      undefined,
    );
  });

  it.each([false, true])('preserves ref selection with stdin=%s', async (stdin) => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsPush(repo, { ref: 'feature', stdin });
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: ['git', '-C', '/repo', 'lfs', 'push', 'origin', stdin ? '--stdin' : 'feature'],
        stdin: stdin ? 'feature\n' : undefined,
      }),
      undefined,
    );
  });

  it('rejects stdin without object IDs or a ref before spawning', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsPush(repo, { stdin: true })).rejects.toThrow(
      'lfsPush with stdin requires objectId or ref',
    );
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });

  it.each([
    '--all',
    'main\n--all',
  ])('refuses a stdin ref that git rev-parse would read as an option: %j', async (ref) => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsPush(repo, { ref, stdin: true })).rejects.toThrow(GitArgumentError);
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });

  it.each([
    [{}, ['origin']],
    [{ ref: 'main' }, ['origin', 'main']],
    [{ all: true }, ['--all', 'origin']],
    [{ all: true, ref: 'main' }, ['--all', 'origin', 'main']],
    [{ all: false, ref: 'main' }, ['origin', 'main']],
  ] as const)('sends --all only when all is set: %j', async (opts, rest) => {
    // Like `git lfs push <remote> <ref>`, a push without --all skips the objects that the
    // remote's tracking refs already reach; without a ref git-lfs refuses it.
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsPush(repo, opts);
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: ['git', '-C', '/repo', 'lfs', 'push', ...rest],
        stdin: undefined,
      }),
      undefined,
    );
  });

  it('lets objectId win over all, as git-lfs does', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    const oid = 'a'.repeat(64);
    await tg.lfsPush(repo, { all: true, objectId: oid });
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: ['git', '-C', '/repo', 'lfs', 'push', '--object-id', 'origin', oid],
      }),
      undefined,
    );
  });

  it.each([
    false,
    true,
  ])('refuses an object ID that is not a SHA-256 digest with stdin=%s', async (stdin) => {
    // git lfs push --object-id joins the ID into a path below .git/lfs/objects, so ../ would
    // name a file outside the object store and upload it.
    for (const objectId of [
      '../../../secret',
      'A'.repeat(64),
      'a'.repeat(63),
      'a'.repeat(65),
      '',
    ]) {
      const adapters = createMockAdapters();
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
      await expect(
        tg.lfsPush(repo, { objectId: ['a'.repeat(64), objectId], stdin }),
      ).rejects.toThrow(GitArgumentError);
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    }
  });

  it('does not spawn when LFS is disabled', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo', 'disabled');
    await tg.lfsPush(repo, { objectId: ['a'.repeat(64)], stdin: true });
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });
});

describe('LFS Extra Operations', () => {
  describe('lfsPreUploadEx', () => {
    it('should return zero counts when LFS is disabled', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo', 'disabled');

      const result = await tg.lfsPreUpload(repo);

      expect(result).toEqual({
        uploadedCount: 0,
        uploadedBytes: 0,
        skippedCount: 0,
      });
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('should execute lfs push with object IDs when provided', async () => {
      const adapters = createMockAdapters([{ stdout: '', stderr: '', exitCode: 0 }]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const oids = ['abc123abc123abc123abc123abc123abc123abc123abc123abc123abc123abcd'];
      const result = await tg.lfsPreUpload(repo, { oids });

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          argv: expect.arrayContaining([
            'git',
            '-C',
            '/repo',
            'lfs',
            'push',
            'origin',
            '--object-id',
            oids[0],
          ]),
        }),
        undefined,
      );
      expect(result.uploadedCount).toBe(1);
    });

    it('should auto-detect OIDs from ls-files when not provided', async () => {
      const adapters = createMockAdapters([
        // First call: lfs ls-files
        {
          stdout:
            'abc123abc123abc123abc123abc123abc123abc123abc123abc123abc123abcd * file1.bin\ndef456def456def456def456def456def456def456def456def456def456efab - file2.bin\n',
          exitCode: 0,
        },
        // Second call: lfs push
        { stdout: '', stderr: '', exitCode: 0 },
      ]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const result = await tg.lfsPreUpload(repo);

      // Should have called ls-files first
      expect(adapters.exec.spawn).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          argv: expect.arrayContaining(['lfs', 'ls-files', '--all', '--long']),
        }),
        undefined,
      );

      // Then should push both OIDs
      expect(result.uploadedCount).toBe(2);
    });

    it('should batch OIDs respecting batchSize', async () => {
      const oids = Array.from({ length: 5 }, (_, i) => `${i}${'0'.repeat(63)}`.slice(0, 64));

      const adapters = createMockAdapters([
        { exitCode: 0 }, // First batch
        { exitCode: 0 }, // Second batch
        { exitCode: 0 }, // Third batch
      ]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const result = await tg.lfsPreUpload(repo, { oids, batchSize: 2 });

      // Should have made 3 calls (2 + 2 + 1)
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(3);
      expect(result.uploadedCount).toBe(5);
    });

    it('should split into batches of 200 OIDs by default', async () => {
      const oids = Array.from({ length: 250 }, (_, i) => `${i}`.padStart(64, '0'));

      const adapters = createMockAdapters([{ exitCode: 0 }, { exitCode: 0 }]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const result = await tg.lfsPreUpload(repo, { oids });

      // 250 OIDs with the default batch size of 200 -> 2 invocations
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(2);
      expect(result.uploadedCount).toBe(250);
    });

    it('should stop after the first failed batch and count the rest as skipped', async () => {
      const oids = Array.from({ length: 5 }, (_, i) => `${i}`.padStart(64, '0'));

      const adapters = createMockAdapters([
        { exitCode: 1, stderr: 'push failed' }, // First batch fails
      ]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const result = await tg.lfsPreUpload(repo, { oids, batchSize: 2 });

      // The first batch runs alone; its failure prevents any further batch.
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
      expect(result.uploadedCount).toBe(0);
      expect(result.skippedCount).toBe(5);
    });

    it('should stop scheduling when a batch is aborted', async () => {
      const oids = Array.from({ length: 4 }, (_, i) => `${i}`.padStart(64, '0'));

      const adapters = createMockAdapters([{ exitCode: 0, aborted: true }]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const result = await tg.lfsPreUpload(repo, { oids, batchSize: 2 });

      expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
      expect(result.uploadedCount).toBe(0);
      expect(result.skippedCount).toBe(4);
    });

    it('should run the first batch alone before widening to the concurrency limit', async () => {
      const oids = Array.from({ length: 60 }, (_, i) => `${i}`.padStart(64, '0'));
      const gates: Array<(override: Partial<SpawnResult>) => void> = [];
      const spawn = vi.fn().mockImplementation(
        () =>
          new Promise<SpawnResult>((resolve) => {
            gates.push((override) =>
              resolve({ stdout: '', stderr: '', exitCode: 0, aborted: false, ...override }),
            );
          }),
      );
      const adapters = createMockAdapters();
      adapters.exec.spawn = spawn;
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const settle = async (): Promise<void> => {
        for (let i = 0; i < 10; i++) {
          await Promise.resolve();
        }
      };

      // batchSize 10 -> 6 batches, default concurrency 4
      const resultPromise = tg.lfsPreUpload(repo, { oids, batchSize: 10 });
      await settle();
      // Warmup: only the first batch is in flight
      expect(spawn).toHaveBeenCalledTimes(1);

      gates[0]?.({});
      await settle();
      // After the warmup batch succeeds, up to `concurrency` batches run
      expect(spawn).toHaveBeenCalledTimes(5);

      // Batch 1 fails: no new batch starts, in-flight batches complete
      gates[1]?.({ exitCode: 1, stderr: 'push failed' });
      await settle();
      expect(spawn).toHaveBeenCalledTimes(5);

      for (const gate of gates.slice(2)) {
        gate({});
      }
      const result = await resultPromise;
      // Batches 0, 2, 3, 4 uploaded; batch 1 failed and batch 5 never started
      expect(result.uploadedCount).toBe(40);
      expect(result.skippedCount).toBe(20);
    });

    it('should reject an object ID that is not a SHA-256 digest before running anything', async () => {
      const adapters = createMockAdapters();
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
      for (const oid of ['../../../secret', 'A'.repeat(64), 'a'.repeat(63)]) {
        await expect(tg.lfsPreUpload(repo, { oids: [oid] })).rejects.toThrow(GitArgumentError);
      }
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('should reject a non-positive batchSize before running anything', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const oids = ['abc123abc123abc123abc123abc123abc123abc123abc123abc123abc123abcd'];
      await expect(tg.lfsPreUpload(repo, { oids, batchSize: 0 })).rejects.toThrow(RangeError);
      await expect(tg.lfsPreUpload(repo, { oids, batchSize: 1.5 })).rejects.toThrow(RangeError);
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('should reject a non-positive concurrency before running anything', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      // No explicit oids: an invalid concurrency must fail before OID auto-detection
      await expect(tg.lfsPreUpload(repo, { concurrency: 0 })).rejects.toThrow(RangeError);
      await expect(tg.lfsPreUpload(repo, { concurrency: 1.5 })).rejects.toThrow(RangeError);
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('should run batches serially when concurrency is 1', async () => {
      const oids = Array.from({ length: 4 }, (_, i) => `${i}`.padStart(64, '0'));

      const adapters = createMockAdapters([{ exitCode: 0 }, { exitCode: 0 }]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const result = await tg.lfsPreUpload(repo, { oids, batchSize: 2, concurrency: 1 });

      expect(adapters.exec.spawn).toHaveBeenCalledTimes(2);
      expect(result.uploadedCount).toBe(4);
    });

    it('should use custom remote when specified', async () => {
      const adapters = createMockAdapters([{ exitCode: 0 }]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const oids = ['abc123abc123abc123abc123abc123abc123abc123abc123abc123abc123abcd'];
      await tg.lfsPreUpload(repo, { oids, remote: 'upstream' });

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          argv: expect.arrayContaining(['lfs', 'push', 'upstream', '--object-id']),
        }),
        undefined,
      );
    });

    it('should count skipped objects on failure', async () => {
      const oids = ['abc123abc123abc123abc123abc123abc123abc123abc123abc123abc123abcd'];
      const adapters = createMockAdapters([
        { exitCode: 1, stderr: 'some error' }, // Failed push
      ]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const result = await tg.lfsPreUpload(repo, { oids });

      expect(result.uploadedCount).toBe(0);
      expect(result.skippedCount).toBe(1);
    });

    it('should return zero counts when ls-files fails', async () => {
      const adapters = createMockAdapters([{ exitCode: 1, stderr: 'not an LFS repo' }]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const result = await tg.lfsPreUpload(repo);

      expect(result).toEqual({
        uploadedCount: 0,
        uploadedBytes: 0,
        skippedCount: 0,
      });
    });

    it('should return zero counts when no OIDs found', async () => {
      const adapters = createMockAdapters([
        { stdout: '', exitCode: 0 }, // Empty ls-files output
      ]);
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo');

      const result = await tg.lfsPreUpload(repo);

      expect(result).toEqual({
        uploadedCount: 0,
        uploadedBytes: 0,
        skippedCount: 0,
      });
    });
  });

  describe('lfsPreDownloadEx', () => {
    const A = 'a'.repeat(64);
    const B = 'b'.repeat(64);
    const C = 'c'.repeat(64);
    type Listed = { name: string; oid: string; size: number; downloaded: boolean };
    const listing = (files: Listed[]) => ({
      stdout: JSON.stringify({ files: files.map((file) => ({ ...file, checkout: false })) }),
    });
    const argvOf = (adapters: RuntimeAdapters) =>
      vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options.argv.slice(3));
    // `git rev-parse --verify <ref>^{commit}` pins the ref before anything is listed.
    const COMMIT = '1'.repeat(40);
    const pinned = { stdout: `${COMMIT}\n` };
    const pin = (ref: string) => ['rev-parse', '--verify', `${ref}^{commit}`];
    // Recent refs are never fetched along with the requested objects.
    const FETCH = ['-c', 'lfs.fetchrecentalways=false', 'lfs', 'fetch'];

    it('should return zero counts when LFS is disabled', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const repo = createWorktreeRepo(runner, '/repo', 'disabled');

      const result = await tg.lfsPreDownload(repo, { ref: 'origin/main' });

      expect(result).toEqual({ downloadedCount: 0, downloadedBytes: 0, skippedCount: 0 });
      // With oids too: nothing is listed, so the requested objects are not counted as skipped.
      expect(await tg.lfsPreDownload(repo, { ref: 'origin/main', oids: [A, B] })).toEqual({
        downloadedCount: 0,
        downloadedBytes: 0,
        skippedCount: 0,
      });
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('fetches the whole ref by name, not object IDs, and counts from the listings', async () => {
      const adapters = createMockAdapters([
        pinned,
        listing([
          { name: 'a.bin', oid: A, size: 10, downloaded: false },
          { name: 'b.bin', oid: B, size: 20, downloaded: true },
          { name: 'copy/a.bin', oid: A, size: 10, downloaded: false },
        ]),
        { exitCode: 0 },
        listing([
          { name: 'a.bin', oid: A, size: 10, downloaded: true },
          { name: 'b.bin', oid: B, size: 20, downloaded: true },
          { name: 'copy/a.bin', oid: A, size: 10, downloaded: true },
        ]),
      ]);
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      const result = await tg.lfsPreDownload(repo, { ref: 'origin/feature' });

      expect(argvOf(adapters)).toEqual([
        pin('origin/feature'),
        ['lfs', 'ls-files', '--json', COMMIT],
        // Empty --include/--exclude clear lfs.fetchinclude/lfs.fetchexclude.
        [...FETCH, '--include=', '--exclude=', 'origin', COMMIT],
        ['lfs', 'ls-files', '--json', COMMIT],
      ]);
      // A once (two paths, one object), B was already local.
      expect(result).toEqual({ downloadedCount: 1, downloadedBytes: 10, skippedCount: 1 });
    });

    it('does not run git lfs fetch when every object is already local', async () => {
      const adapters = createMockAdapters([
        pinned,
        listing([{ name: 'a.bin', oid: A, size: 10, downloaded: true }]),
      ]);
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      const result = await tg.lfsPreDownload(repo, { ref: 'main' });

      expect(argvOf(adapters)).toEqual([pin('main'), ['lfs', 'ls-files', '--json', COMMIT]]);
      expect(result).toEqual({ downloadedCount: 0, downloadedBytes: 0, skippedCount: 1 });
    });

    it('fetches requested object IDs through anchored --include paths in batches', async () => {
      const adapters = createMockAdapters([
        pinned,
        listing([
          { name: 'dir/a*.bin', oid: A, size: 10, downloaded: false },
          { name: 'x,y.bin', oid: B, size: 20, downloaded: false },
          { name: 'z.bin', oid: B, size: 20, downloaded: false },
          { name: 'c.bin', oid: C, size: 30, downloaded: false },
        ]),
        { exitCode: 0 },
        { exitCode: 0 },
        listing([
          { name: 'dir/a*.bin', oid: A, size: 10, downloaded: true },
          { name: 'x,y.bin', oid: B, size: 20, downloaded: true },
          { name: 'z.bin', oid: B, size: 20, downloaded: true },
          { name: 'c.bin', oid: C, size: 30, downloaded: false },
        ]),
      ]);
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      const result = await tg.lfsPreDownload(repo, {
        ref: 'origin/main',
        oids: [A, B, A, 'f'.repeat(64)],
        batchSize: 1,
        remote: 'upstream',
      });

      expect(argvOf(adapters)).toEqual([
        pin('origin/main'),
        ['lfs', 'ls-files', '--json', COMMIT],
        // A path without a comma is preferred when the object has one.
        [...FETCH, '--include=/dir/a[*].bin', '--exclude=', 'upstream', COMMIT],
        [...FETCH, '--include=/z.bin', '--exclude=', 'upstream', COMMIT],
        ['lfs', 'ls-files', '--json', COMMIT],
      ]);
      // C was not requested; the unknown OID counts as skipped.
      expect(result).toEqual({ downloadedCount: 2, downloadedBytes: 30, skippedCount: 1 });
    });

    it('throws when git lfs fetch fails instead of reporting the objects as skipped', async () => {
      const adapters = createMockAdapters([
        pinned,
        listing([{ name: 'a.bin', oid: A, size: 10, downloaded: false }]),
        { exitCode: 2, stderr: 'batch request failed' },
      ]);
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      await expect(tg.lfsPreDownload(repo, { ref: 'main', oids: [A] })).rejects.toThrow(GitError);
    });

    it('checks its arguments before the LFS mode and the oids list', async () => {
      const adapters = createMockAdapters();
      const disabled = createWorktreeRepo(new CliRunner(adapters), '/repo', 'disabled');
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      // @ts-expect-error oids needs a ref.
      await expect(tg.lfsPreDownload(disabled, { oids: [A] })).rejects.toThrow(GitArgumentError);
      await expect(tg.lfsPreDownload(repo, { ref: '-x', oids: [] })).rejects.toThrow(
        GitArgumentError,
      );
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('rejects oids without a ref before running anything', async () => {
      const adapters = createMockAdapters();
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      // @ts-expect-error git lfs fetch selects objects by ref and path, so oids needs a ref.
      await expect(tg.lfsPreDownload(repo, { oids: [A] })).rejects.toThrow(GitArgumentError);
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('downloads nothing for an empty oids list', async () => {
      const adapters = createMockAdapters();
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      const result = await tg.lfsPreDownload(repo, { ref: 'main', oids: [] });

      expect(result).toEqual({ downloadedCount: 0, downloadedBytes: 0, skippedCount: 0 });
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('should reject a non-positive batchSize before running anything', async () => {
      const adapters = createMockAdapters();
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      await expect(
        tg.lfsPreDownload(repo, { ref: 'main', oids: [A], batchSize: 0 }),
      ).rejects.toThrow(RangeError);
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('should return zero counts when no ref or OIDs provided', async () => {
      const adapters = createMockAdapters();
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      const result = await tg.lfsPreDownload(repo, {});

      expect(result).toEqual({ downloadedCount: 0, downloadedBytes: 0, skippedCount: 0 });
      expect(adapters.exec.spawn).not.toHaveBeenCalled();
    });

    it('splits a batch whose --include value would grow too long', async () => {
      const long = (c: string) => `${c.repeat(9_000)}.bin`;
      const before = [A, B, C].map((oid, i) => ({
        name: long('abc'[i] ?? ''),
        oid,
        size: 1,
        downloaded: false,
      }));
      const adapters = createMockAdapters([
        pinned,
        listing(before),
        { exitCode: 0 },
        { exitCode: 0 },
        listing(before.map((file) => ({ ...file, downloaded: true }))),
      ]);
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      const result = await tg.lfsPreDownload(repo, { ref: 'main', oids: [A, B, C] });

      const fetches = argvOf(adapters).filter((argv) => argv[3] === 'fetch');
      // Two 9,005-character patterns fit in 24,000 characters; the third starts a new batch.
      expect(fetches.map((argv) => argv[4]?.split(',').length)).toEqual([2, 1]);
      expect(result.downloadedCount).toBe(3);
    });

    it('refuses a requested path too long for one command line before fetching', async () => {
      const adapters = createMockAdapters([
        pinned,
        listing([{ name: `${'x'.repeat(24_000)}.bin`, oid: A, size: 1, downloaded: false }]),
      ]);
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      await expect(tg.lfsPreDownload(repo, { ref: 'main', oids: [A] })).rejects.toThrow(
        GitArgumentError,
      );
      expect(argvOf(adapters).some((argv) => argv[3] === 'fetch')).toBe(false);
    });

    it('counts the quoting of double quotes and backslashes toward the length limit', async () => {
      const quoted = (c: string) => `${'"'.repeat(7_000)}${c}.bin`;
      const before = [A, B].map((oid, i) => ({
        name: quoted('ab'[i] ?? ''),
        oid,
        size: 1,
        downloaded: false,
      }));
      const adapters = createMockAdapters([
        pinned,
        listing(before),
        { exitCode: 0 },
        { exitCode: 0 },
        listing(before.map((file) => ({ ...file, downloaded: true }))),
      ]);
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      await tg.lfsPreDownload(repo, { ref: 'main', oids: [A, B] });

      // 7,006 characters each, but about 14,000 once each quote is escaped: one per batch.
      const fetches = argvOf(adapters).filter((argv) => argv[3] === 'fetch');
      expect(fetches).toHaveLength(2);
    });

    it('throws when the ref does not name a commit', async () => {
      const adapters = createMockAdapters([
        { exitCode: 128, stderr: 'fatal: Needed a single revision' },
      ]);
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      await expect(tg.lfsPreDownload(repo, { ref: 'nonexistent' })).rejects.toThrow(GitError);
    });

    it('throws when the ref cannot be listed', async () => {
      const adapters = createMockAdapters([
        pinned,
        { exitCode: 2, stderr: 'Could not scan for Git LFS tree' },
      ]);
      const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');

      await expect(tg.lfsPreDownload(repo, { ref: 'nonexistent' })).rejects.toThrow(GitError);
    });
  });
});

describe('lfsTrackList', () => {
  const argvOf = (adapters: RuntimeAdapters) =>
    vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options.argv.slice(3));

  it('reads `git lfs track --json`', async () => {
    const adapters = createMockAdapters([
      {
        stdout: JSON.stringify({
          patterns: [{ pattern: '*.psd', source: '.gitattributes', lockable: true, tracked: true }],
        }),
      },
    ]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsTrackList(repo)).resolves.toEqual([
      { pattern: '*.psd', source: '.gitattributes', lockable: true },
    ]);
    expect(argvOf(adapters)).toEqual([['lfs', 'track', '--json']]);
  });

  it('falls back to the text listing when Git LFS rejects --json (before 3.2)', async () => {
    const adapters = createMockAdapters([
      { stderr: 'Error: unknown flag: --json', exitCode: 127 },
      {
        stdout: 'Listing tracked patterns\n    *.bin (.gitattributes)\nListing excluded patterns\n',
      },
    ]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsTrackList(repo)).resolves.toEqual([
      { pattern: '*.bin', source: '.gitattributes', lockable: false },
    ]);
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'track', '--json'],
      ['lfs', 'track'],
    ]);
  });
  it('throws a failure of `git lfs track --json` without running the text listing', async () => {
    const adapters = createMockAdapters([
      { stderr: 'bad config line 1 in file .git/config\n', exitCode: 2 },
    ]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsTrackList(repo)).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message: expect.stringContaining('bad config line 1'),
    });
    expect(argvOf(adapters)).toEqual([['lfs', 'track', '--json']]);
  });
});

describe('lfs lock commands', () => {
  const argvOf = (adapters: RuntimeAdapters) =>
    vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options.argv.slice(3));
  const lock = {
    id: '7',
    path: 'a.bin',
    owner: { name: 'A' },
    // biome-ignore lint/style/useNamingConvention: Git LFS JSON field
    locked_at: '2026-01-01T00:00:00Z',
  };
  // git-lfs 3 prints an array with one entry per locked path.
  const lockJson = JSON.stringify([lock]);

  it('sends the unlock ID attached to --id so later flags are not taken as its value', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsUnlock(repo, '7', { id: '7', force: true, remote: 'origin' });
    await tg.lfsUnlock(repo, '', { id: '-7' });
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'unlock', '--force', '--remote=origin', '--id=7'],
      ['lfs', 'unlock', '--id=-7'],
    ]);
  });

  it('unlocks a path as an operand after the flags', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsUnlock(repo, 'a.bin', { force: true, remote: 'origin' });
    expect(argvOf(adapters)).toEqual([['lfs', 'unlock', '--force', '--remote=origin', 'a.bin']]);
  });

  it('refuses an unlock whose path differs from its ID', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsUnlock(repo, 'a.bin', { id: '7' })).rejects.toThrow(GitArgumentError);
    await expect(tg.lfsUnlock(repo, '-a', {})).rejects.toThrow(GitArgumentError);
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });

  it("runs the lock functions with the 'disabled' LFS mode too", async () => {
    const adapters = createMockAdapters([{ stdout: lockJson }, { stdout: '' }, { stdout: '[]' }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo', 'disabled');
    expect((await tg.lfsLock(repo, 'a.bin')).id).toBe('7');
    await tg.lfsUnlock(repo, 'a.bin');
    expect(await tg.lfsLocks(repo)).toEqual([]);
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'lock', '--json', 'a.bin'],
      ['lfs', 'unlock', 'a.bin'],
      ['lfs', 'locks', '--json'],
    ]);
    // The options are checked as with any other mode.
    await expect(tg.lfsLocks(repo, { limit: -1 })).rejects.toThrow(GitArgumentError);
  });

  it('throws when git-lfs printed [] after its request to the lock server failed', async () => {
    const trace = '10:34:11.831976 trace git-lfs: HTTP: ';
    const adapters = createMockAdapters([
      { stdout: '[]', stderr: `${trace}GET http://h/r.git/info/lfs/locks\n${trace}403\n` },
      { stdout: '[]', stderr: `${trace}GET http://h/r.git/info/lfs/locks\n${trace}200\n` },
      { stdout: '[]', stderr: 'fatal: not read by --local\n' },
    ]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    const error = await tg.lfsLocks(repo).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).category).toBe('auth');
    expect((error as GitError).message).toContain('HTTP 403');
    expect((error as GitError).isRetryable()).toBe(false);
    expect(await tg.lfsLocks(repo)).toEqual([]);
    // --local asks no server: no trace, and its standard error is not read.
    expect(await tg.lfsLocks(repo, { local: true })).toEqual([]);
    const spawn = adapters.exec.spawn as ReturnType<typeof vi.fn>;
    const envs = spawn.mock.calls.map((call) => (call[0] as { env?: Record<string, string> }).env);
    expect(envs.map((env) => env?.GIT_TRACE)).toEqual(['1', '1', undefined]);
  });

  it('retries a failed lock search after a 503, not after a 404', async () => {
    const trace = '10:34:11.831976 trace git-lfs: HTTP: ';
    const answer = (status: number) => ({
      stdout: '[]',
      stderr: `${trace}GET http://h/r.git/info/lfs/locks\n${trace}${status}\n`,
    });
    const repo = createWorktreeRepo(
      new CliRunner(createMockAdapters([answer(503), answer(404)])),
      '/repo',
    );
    const unavailable = (await tg.lfsLocks(repo).catch((e: unknown) => e)) as GitError;
    expect([unavailable.category, unavailable.isRetryable()]).toEqual(['lfs', true]);
    const missing = (await tg.lfsLocks(repo).catch((e: unknown) => e)) as GitError;
    expect([missing.category, missing.isRetryable()]).toEqual(['lfs', false]);
  });

  it('decides retrying by the answer, not by a traced body chunk that reads as a status', async () => {
    const trace = '10:34:11.831976 trace git-lfs: HTTP: ';
    const answer = (status: number, chunk: number) => ({
      stdout: '[]',
      stderr:
        `${trace}GET http://h/r.git/info/lfs/locks\n${trace}${status}\n` +
        `${trace}{"message":"\n${trace}${chunk}\n${trace}"}\n`,
    });
    const repo = createWorktreeRepo(
      new CliRunner(createMockAdapters([answer(503, 404), answer(404, 503)])),
      '/repo',
    );
    const unavailable = (await tg.lfsLocks(repo).catch((e: unknown) => e)) as GitError;
    expect([unavailable.message, unavailable.isRetryable()]).toEqual([
      'git lfs locks reported no error, but the lock server answered HTTP 503',
      true,
    ]);
    const missing = (await tg.lfsLocks(repo).catch((e: unknown) => e)) as GitError;
    expect([missing.message, missing.isRetryable()]).toEqual([
      'git lfs locks reported no error, but the lock server answered HTTP 404',
      false,
    ]);
  });

  it('refuses a negative locks limit unless the search is local or cached', async () => {
    const adapters = createMockAdapters([{ stdout: '[]' }, { stdout: '[]' }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsLocks(repo, { limit: -1 })).rejects.toThrow(GitArgumentError);
    await expect(tg.lfsLocks(repo, { cached: true, verify: true, limit: -1 })).rejects.toThrow(
      GitArgumentError,
    );
    // A limit a getter provides is checked as well as sent.
    class LimitGetter {
      public get limit(): number {
        return -1;
      }
    }
    await expect(tg.lfsLocks(repo, new LimitGetter())).rejects.toThrow(GitArgumentError);
    await tg.lfsLocks(repo, { local: true, limit: -1 });
    // The --json this method sends makes git-lfs answer a cached search with an empty list.
    await tg.lfsLocks(repo, { cached: true, limit: -1 });
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'locks', '--json', '--local', '--limit', '-1'],
      ['lfs', 'locks', '--json', '--cached', '--limit', '-1'],
    ]);
  });

  it('reads each unlock and locks option once, so the checked value is the one sent', async () => {
    const adapters = createMockAdapters([{ stdout: '' }, { stdout: '[]' }, { stdout: '[]' }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    // Getters that answer differently on each read: the first answer is the one checked.
    const sequence = <T>(...values: T[]): (() => T) => {
      let index = 0;
      return (): T => values[Math.min(index++, values.length - 1)] as T;
    };
    const nextId = sequence('7', '7', '8');
    class ChangingId {
      public get id(): string {
        return nextId();
      }
    }
    await tg.lfsUnlock(repo, '7', new ChangingId());
    const nextLimit = sequence(1, -1);
    class ChangingLimit {
      public get limit(): number {
        return nextLimit();
      }
    }
    await tg.lfsLocks(repo, new ChangingLimit());
    // Own enumerable getters are read once too: a second read would throw.
    const once = <T>(value: T): (() => T) => {
      let read = false;
      return (): T => {
        if (read) {
          throw new Error('read twice');
        }
        read = true;
        return value;
      };
    };
    const ownLimit = once(2);
    const ownLocal = once(true);
    await tg.lfsLocks(repo, {
      get limit(): number {
        return ownLimit();
      },
      get local(): boolean {
        return ownLocal();
      },
    });
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'unlock', '--id=7'],
      ['lfs', 'locks', '--json', '--limit', '1'],
      ['lfs', 'locks', '--json', '--local', '--limit', '2'],
    ]);
  });

  it('reads the lock from the array git-lfs 3 prints and from a legacy object', async () => {
    const adapters = createMockAdapters([
      { stdout: lockJson },
      { stdout: JSON.stringify({ ...lock, owner: null }) },
      { stdout: '[]' },
    ]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    const expected = { id: '7', path: 'a.bin', lockedAt: new Date('2026-01-01T00:00:00Z') };
    expect(await tg.lfsLock(repo, 'a.bin')).toEqual({ ...expected, owner: { name: 'A' } });
    expect(await tg.lfsLock(repo, 'a.bin')).toEqual({ ...expected, owner: { name: '' } });
    await expect(tg.lfsLock(repo, 'a.bin')).rejects.toThrow(GitError);
  });

  it('attaches lock and locks values to their flags', async () => {
    const adapters = createMockAdapters([{ stdout: lockJson }, { stdout: '[]' }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsLock(repo, 'a.bin', { remote: '-r' });
    await tg.lfsLocks(repo, { remote: 'origin', path: '-p', id: '-i' });
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'lock', '--json', '--remote=-r', 'a.bin'],
      ['lfs', 'locks', '--json', '--remote=origin', '--path=-p', '--id=-i'],
    ]);
  });
});

describe('lfs migrate values', () => {
  const argvOf = (adapters: RuntimeAdapters) =>
    vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options.argv.slice(3));

  it('refuses byte sizes and units that git-lfs cannot parse and keeps the ones it reads', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsMigrateInfo(repo, { above: 'x' })).rejects.toThrow(GitArgumentError);
    await expect(tg.lfsMigrateInfo(repo, { above: '16384pib' })).rejects.toThrow(GitArgumentError);
    await expect(tg.lfsMigrateInfo(repo, { unit: 'k' })).rejects.toThrow(GitArgumentError);
    await expect(tg.lfsMigrateImport(repo, { above: '1e5' })).rejects.toThrow(GitArgumentError);
    await tg.lfsMigrateInfo(repo, { above: '1,000 KiB', unit: ' mb ' });
    await tg.lfsMigrateInfo(repo, { above: 1024 });
    // --no-rewrite returns before git-lfs reads --above.
    await tg.lfsMigrateImport(repo, { noRewrite: true, above: 'x', files: ['a.bin'] });
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'migrate', 'info', '--above=1,000 KiB', '--unit= mb '],
      ['lfs', 'migrate', 'info', '--above=1024'],
      ['lfs', 'migrate', 'import', '--above=x', '--no-rewrite', '--', 'a.bin'],
    ]);
  });

  it('refuses empty, caret-only and dash-leading references', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    for (const refs of ['', '^', '^^', '--all', ['main', '-x']]) {
      await expect(tg.lfsMigrateInfo(repo, { refs })).rejects.toThrow(GitArgumentError);
      await expect(tg.lfsMigrateImport(repo, { refs })).rejects.toThrow(GitArgumentError);
      await expect(tg.lfsMigrateExport(repo, { include: '*.bin', refs })).rejects.toThrow(
        GitArgumentError,
      );
    }
    await tg.lfsMigrateInfo(repo, { refs: ['main', '^v1'] });
    // One reference may be given outside a list.
    await tg.lfsMigrateExport(repo, { include: '*.bin', refs: 'main' });
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'migrate', 'info', '--', 'main', '^v1'],
      ['lfs', 'migrate', 'export', '--include=*.bin', '--', 'main'],
    ]);
  });

  it('refuses reference lists that pflag cannot read and dash-led or multi-line fields', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    for (const includeRef of ['"', 'a"b', '"main', '--all', 'main,-x', '"-x"', 'main\n--all']) {
      await expect(tg.lfsMigrateInfo(repo, { includeRef })).rejects.toThrow(GitArgumentError);
      await expect(tg.lfsMigrateInfo(repo, { excludeRef: [includeRef] })).rejects.toThrow(
        GitArgumentError,
      );
    }
    // --no-rewrite never reads the references, but pflag still parses the flag.
    await expect(
      tg.lfsMigrateImport(repo, { noRewrite: true, includeRef: '"', files: ['a.bin'] }),
    ).rejects.toThrow(GitArgumentError);
    // The dash policy holds with noRewrite too, where git-lfs never reads the references.
    await expect(
      tg.lfsMigrateImport(repo, { noRewrite: true, includeRef: '--all', files: ['a.bin'] }),
    ).rejects.toThrow(GitArgumentError);
    await tg.lfsMigrateInfo(repo, { includeRef: ['"main","v1"'], excludeRef: 'refs/tags/v0' });
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'migrate', 'info', '--include-ref="main","v1"', '--exclude-ref=refs/tags/v0'],
    ]);
  });

  it('refuses filter patterns that wildmatch panics on', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    for (const pattern of ['[[:bogus:]]', '[[:a', '[a-', 'x/[^[:nope:]]']) {
      await expect(tg.lfsMigrateInfo(repo, { include: pattern })).rejects.toThrow(GitArgumentError);
      await expect(tg.lfsMigrateImport(repo, { exclude: ['*.bin', pattern] })).rejects.toThrow(
        GitArgumentError,
      );
      await expect(tg.lfsMigrateExport(repo, { include: pattern })).rejects.toThrow(
        GitArgumentError,
      );
    }
    // --no-rewrite returns before git-lfs builds the filter; Go lowers U+0130 to a plain i.
    await tg.lfsMigrateImport(repo, { noRewrite: true, include: '[[:bogus:]]', files: ['a.bin'] });
    await tg.lfsMigrateInfo(repo, { include: ['[[:ALPHA:]]', '[[:d\u0130git:]]', '\\[[:x:]]'] });
    expect(argvOf(adapters)).toEqual([
      ['lfs', 'migrate', 'import', '--include=[[:bogus:]]', '--no-rewrite', '--', 'a.bin'],
      ['lfs', 'migrate', 'info', '--include=[[:ALPHA:]],[[:d\u0130git:]],\\[[:x:]]'],
    ]);
  });

  it('refuses an export whose include list holds only white space', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsMigrateExport(repo, { include: ' \u0085' })).rejects.toThrow(
      GitArgumentError,
    );
    // Git LFS reads ',' as two empty patterns, which match nothing: refused as well.
    await expect(tg.lfsMigrateExport(repo, { include: ',' })).rejects.toThrow(
      'lfsMigrateExport: include must name a path in each comma-separated pattern',
    );
    expect(argvOf(adapters)).toEqual([]);
  });
});

/** `git lfs prune` output, as Git LFS 3.8.0 prints it on a pipe. */
const PRUNE_SUMMARY_38 =
  '6 local objects, 3 retained, done.\nDeleting objects: 100% (3/3), done.\n';

describe('lfsPrune', () => {
  it.each([
    [
      'Git LFS 3.8.0',
      { dryRun: false },
      '6 local objects, 3 retained, done.\nDeleting objects: 100% (3/3), done.\n',
      { localObjects: 6, retained: 3, pruned: 3 },
    ],
    [
      'Git LFS 3.8.0 dry run',
      { dryRun: true },
      '6 local objects, 3 retained, done.\n3 files would be pruned (9 B), done.\n',
      { localObjects: 6, retained: 3, pruned: 3, prunedSize: '9 B' },
    ],
    [
      'Git LFS 3.8.0 verbose dry run, whose object list replaces the count',
      { dryRun: true, verbose: true },
      '6 local objects, 3 retained, done.\n\n * 2d27fbdf (3 B), done.\n',
      { localObjects: 6, retained: 3, pruned: undefined },
    ],
    [
      'Git LFS 2.13.3 verbose dry run',
      { dryRun: true, verbose: true },
      'prune: 6 local object(s), 3 retained, done.\n\n * 2d27fbdf (3 B), done.\n',
      { localObjects: 6, retained: 3, pruned: undefined },
    ],
    [
      'Git LFS 3.8.0 verbose run',
      { verbose: true },
      '6 local objects, 3 retained, done.\n\n2d27fbdf (3 B), done.\n' +
        'Deleting objects: 100% (3/3), done.\n',
      { localObjects: 6, retained: 3, pruned: 3 },
    ],
    [
      'Git LFS 3.8.0 dry run with nothing to prune',
      { dryRun: true },
      '1 local object, 1 retained, done.\n',
      { localObjects: 1, retained: 1, pruned: 0 },
    ],
    [
      'Git LFS 3.8.0 remote check that kept objects the remote lacks',
      { verifyRemote: true, whenUnverified: 'continue' as const },
      '4 local objects, 1 retained, 2 verified with remote, 1 not on remote, done.\n' +
        'Deleting objects:  50% (1/2)\rDeleting objects: 100% (2/2), done.\n',
      { localObjects: 4, retained: 1, pruned: 2, verifiedWithRemote: 2, notOnRemote: 1 },
    ],
    [
      'Git LFS 3.8.0 with nothing to prune',
      {},
      '1 local object, 1 retained, done.\n',
      { localObjects: 1, retained: 1, pruned: 0 },
    ],
    [
      'Git LFS 2.13.3',
      {},
      'prune: 6 local object(s), 3 retained, done.\nprune: Deleting objects: 100% (3/3), done.\n',
      { localObjects: 6, retained: 3, pruned: 3 },
    ],
    [
      'Git LFS 2.13.3 dry run with a remote check',
      { dryRun: true, verifyRemote: true },
      'prune: 6 local object(s), 3 retained, 3 verified with remote, done.\n' +
        'prune: 3 file(s) would be pruned (9 B), done.\n',
      { localObjects: 6, retained: 3, pruned: 3, prunedSize: '9 B', verifiedWithRemote: 3 },
    ],
  ])('reads the summary of %s', async (_name, opts, stdout, expected) => {
    const adapters = createMockAdapters([{ stdout }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    expect(await tg.lfsPrune(repo, opts)).toEqual(expected);
  });

  it.each([
    ['no output', {}],
    ['no output in a dry run', { dryRun: true }],
  ])('counts no objects for %s, which Git LFS prints with no local object', async (_name, opts) => {
    const adapters = createMockAdapters([{ stdout: '' }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    expect(await tg.lfsPrune(repo, opts)).toEqual({ localObjects: 0, retained: 0, pruned: 0 });
  });

  it.each([
    ['no summary', {}, 'something else\n'],
    ['no summary in a dry run', { dryRun: true }, 'something else\n'],
  ])('leaves every count undefined for %s', async (_name, opts, stdout) => {
    const adapters = createMockAdapters([{ stdout }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    expect(await tg.lfsPrune(repo, opts)).toEqual({
      localObjects: undefined,
      retained: undefined,
      pruned: undefined,
    });
  });

  it('sends the config overrides and refuses verifyRemote with noVerifyRemote', async () => {
    const adapters = createMockAdapters([{ stdout: PRUNE_SUMMARY_38 }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsPrune(repo, { noVerifyRemote: true, noVerifyUnreachable: true });
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: [
          'git',
          '-C',
          '/repo',
          'lfs',
          'prune',
          '--no-verify-remote',
          '--no-verify-unreachable',
        ],
      }),
      undefined,
    );
    await expect(
      // @ts-expect-error -- git lfs prune refuses --verify-remote with --no-verify-remote
      tg.lfsPrune(repo, { verifyRemote: true, noVerifyRemote: true }),
    ).rejects.toThrow(GitArgumentError);
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
  });

  it('refuses a whenUnverified value git-lfs does not know before spawning', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    for (const value of ['', 'constructor', 'HALT']) {
      await expect(tg.lfsPrune(repo, { whenUnverified: value as 'halt' })).rejects.toThrow(
        GitArgumentError,
      );
    }
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });

  it('spells the Git LFS 3.8.0 flags and values', async () => {
    const adapters = createMockAdapters([{ stdout: PRUNE_SUMMARY_38 }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsPrune(repo, {
      verifyRemote: true,
      verifyUnreachable: true,
      whenUnverified: 'continue',
    });
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: [
          'git',
          '-C',
          '/repo',
          'lfs',
          'prune',
          '--verify-remote',
          '--verify-unreachable',
          '--when-unverified=continue',
        ],
      }),
      undefined,
    );
  });

  it.each([
    ['panic', 'halt'],
    ['ignore', 'continue'],
  ] as const)('maps the deprecated %s to %s and verifyUnreferenced to --verify-unreachable', async (alias, mode) => {
    const adapters = createMockAdapters([{ stdout: PRUNE_SUMMARY_38 }]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await tg.lfsPrune(repo, { verifyUnreferenced: true, whenUnverified: alias });
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: [
          'git',
          '-C',
          '/repo',
          'lfs',
          'prune',
          '--verify-unreachable',
          `--when-unverified=${mode}`,
        ],
      }),
      undefined,
    );
  });
});

describe('lfsFetch', () => {
  it('refuses --json with --prune, which git lfs fetch rejects, before spawning', async () => {
    const adapters = createMockAdapters();
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    await expect(tg.lfsFetch(repo, { json: true, prune: true } as never)).rejects.toThrow();
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
    await tg.lfsFetch(repo, { json: true });
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
  });

  it('refuses filter patterns that wildmatch panics on in fetch, pull and ls-files', async () => {
    const adapters = createMockAdapters([
      { stdout: '' },
      { stdout: '' },
      { stdout: '{"files":[]}' },
    ]);
    const repo = createWorktreeRepo(new CliRunner(adapters), '/repo');
    for (const pattern of ['[[:bogus:]]', '[[:a', 'x[a-', '[a-,b', 'x/[^[:nope:]]']) {
      await expect(tg.lfsFetch(repo, { include: pattern })).rejects.toThrow(GitArgumentError);
      await expect(tg.lfsFetch(repo, { exclude: ['*.bin', pattern] })).rejects.toThrow(
        GitArgumentError,
      );
      await expect(tg.lfsPull(repo, { include: [pattern] })).rejects.toThrow(GitArgumentError);
      await expect(tg.lfsPull(repo, { exclude: ['*.bin', pattern] })).rejects.toThrow(
        GitArgumentError,
      );
      await expect(tg.lfsLsFiles(repo, { include: pattern })).rejects.toThrow(GitArgumentError);
      await expect(tg.lfsLsFiles(repo, { exclude: [pattern] })).rejects.toThrow(GitArgumentError);
    }
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
    // CleanPaths drops a trailing backslash; Go lowers U+0130 to a plain i.
    await tg.lfsFetch(repo, { include: ['[[:ALPHA:]]', '[[:d\u0130git:]]', 'x[a\\', 'a['] });
    await tg.lfsPull(repo, { exclude: ['\\[[:x:]]'] });
    await tg.lfsLsFiles(repo, { include: 'x[a\\' });
    expect(
      vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options.argv.slice(3)),
    ).toEqual([
      ['lfs', 'fetch', '--include', '[[:ALPHA:]],[[:d\u0130git:]],x[a\\,a['],
      ['lfs', 'pull', '--exclude', '\\[[:x:]]'],
      ['lfs', 'ls-files', '--json', '--include', 'x[a\\'],
    ]);
  });
});
