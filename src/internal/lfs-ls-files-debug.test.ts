import { describe, expect, it, vi } from 'vitest';
import type { RuntimeAdapters, SpawnResult } from '../core/adapters.js';
import { lfsPreDownloadEx as lfsPreDownload } from '../functions/extended/lfs.js';
import { lfsLsFiles } from '../functions/lfs.js';
import { CliRunner } from '../runner/cli-runner.js';
import {
  lfsRejectedJsonFlag,
  parseLfsFilesDebug,
  parseLfsFilesJson,
  parseLfsRefObjectsDebug,
  parseLfsRefObjectsJson,
} from './lfs-output.js';
import { createWorktreeRepo } from './repo-state.js';

// Recorded from one repository: `git lfs ls-files --debug` of git-lfs 3.0.2 (2.13.3 and 3.1.4
// print the same bytes) and `git lfs ls-files --json` of git-lfs 3.8.0. It holds a path with a
// space (deleted from the working tree), one with a line feed, and one with non-ASCII letters
// and " (".
const DEBUG =
  'filepath: a b.bin\n    size: 4\ncheckout: false\ndownload: true\n     oid: sha256 61be55a8e2f6b4e172338bddf184d6dbee29c98853e0a0485ecee7f27b9af0b4\n version: https://git-lfs.github.com/spec/v1\n\nfilepath: nl\nname.bin\n    size: 1\ncheckout: true\ndownload: true\n     oid: sha256 2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881\n version: https://git-lfs.github.com/spec/v1\n\nfilepath: 日本 (1).bin\n    size: 2\ncheckout: true\ndownload: true\n     oid: sha256 ef90d9c1ec76b1edc9edfaf2c0c05359c10ccc49ae8ecf7b7fd25ce9c02e86a4\n version: https://git-lfs.github.com/spec/v1\n\n';
const JSON_OUTPUT =
  '{\n "files": [\n  {\n   "name": "a b.bin",\n   "size": 4,\n   "checkout": false,\n   "downloaded": true,\n   "oid_type": "sha256",\n   "oid": "61be55a8e2f6b4e172338bddf184d6dbee29c98853e0a0485ecee7f27b9af0b4",\n   "version": "https://git-lfs.github.com/spec/v1"\n  },\n  {\n   "name": "nl\\nname.bin",\n   "size": 1,\n   "checkout": true,\n   "downloaded": true,\n   "oid_type": "sha256",\n   "oid": "2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881",\n   "version": "https://git-lfs.github.com/spec/v1"\n  },\n  {\n   "name": "日本 (1).bin",\n   "size": 2,\n   "checkout": true,\n   "downloaded": true,\n   "oid_type": "sha256",\n   "oid": "ef90d9c1ec76b1edc9edfaf2c0c05359c10ccc49ae8ecf7b7fd25ce9c02e86a4",\n   "version": "https://git-lfs.github.com/spec/v1"\n  }\n ]\n}\n';
// git-lfs 3.0.2 (and 2.13.3, 3.1.4) for `git lfs ls-files --json`, exit 127.
const UNKNOWN_JSON = 'Error: unknown flag: --json\n';

describe('git lfs ls-files --debug (Git LFS before 3.2)', () => {
  it('reads the same entries as --json of a later Git LFS', () => {
    expect(parseLfsFilesDebug(DEBUG)).toEqual(parseLfsFilesJson(JSON_OUTPUT));
    expect(parseLfsRefObjectsDebug(DEBUG)).toEqual(parseLfsRefObjectsJson(JSON_OUTPUT));
    expect(parseLfsFilesDebug(DEBUG).map((entry) => entry.path)).toEqual([
      'a b.bin',
      'nl\nname.bin',
      '日本 (1).bin',
    ]);
  });

  it('refuses a path that holds the size line itself instead of misreading it', () => {
    const forged = DEBUG.replace('filepath: a b.bin', 'filepath: a\n    size: 9\nb.bin');
    expect(() => parseLfsFilesDebug(forged)).toThrow(
      expect.objectContaining({ kind: 'ParseError' }),
    );
  });

  it('reads download: false as an object that is not downloaded', () => {
    const notDownloaded = DEBUG.replace('download: true', 'download: false');
    const objects = parseLfsRefObjectsDebug(notDownloaded);
    expect(objects.map((object) => object.downloaded)).toEqual([false, true, true]);
    expect(parseLfsFilesDebug(notDownloaded)[0]).toMatchObject({ path: 'a b.bin' });
  });

  it('reads a size of 0', () => {
    expect(parseLfsFilesDebug(DEBUG.replace('size: 4\n', 'size: 0\n'))[0]).toMatchObject({
      size: 0,
    });
  });

  it('reads an empty listing as no files', () => {
    expect(parseLfsFilesDebug('')).toEqual([]);
  });

  it.each([
    ['a truncated record', DEBUG.slice(0, -1)],
    ['a short object ID', DEBUG.replace(/sha256 61be55a8/, 'sha256 61be55a')],
    ['a non-numeric size', DEBUG.replace('size: 4\n', 'size: 4 B\n')],
    ['an unknown checkout value', DEBUG.replace('checkout: false', 'checkout: maybe')],
    ['leading text', `Listing\n${DEBUG}`],
    ['an unsafe size', DEBUG.replace('size: 4\n', 'size: 9007199254740993\n')],
    ['a size with a leading zero', DEBUG.replace('size: 4\n', 'size: 04\n')],
    ['a size of 00', DEBUG.replace('size: 4\n', 'size: 00\n')],
  ])('refuses %s as a ParseError', (_name, stdout) => {
    expect(() => parseLfsFilesDebug(stdout)).toThrow(
      expect.objectContaining({ kind: 'ParseError' }),
    );
  });

  it('falls back only when Git LFS refuses --json as an unknown flag', () => {
    expect(lfsRejectedJsonFlag({ exitCode: 127, stderr: UNKNOWN_JSON })).toBe(true);
    expect(lfsRejectedJsonFlag({ exitCode: 0, stderr: UNKNOWN_JSON })).toBe(false);
    expect(
      lfsRejectedJsonFlag({ exitCode: 2, stderr: 'Cannot use --all with explicit reference' }),
    ).toBe(false);
    expect(lfsRejectedJsonFlag({ exitCode: 127, stderr: 'Error: unknown flag: --jsonx\n' })).toBe(
      false,
    );
  });
});

function adapters(results: Partial<SpawnResult>[]): RuntimeAdapters {
  let index = 0;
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
      spawn: vi.fn().mockImplementation(() => ({
        stdout: '',
        stderr: '',
        exitCode: 0,
        aborted: false,
        ...results[index++],
      })),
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
const argvOf = (a: RuntimeAdapters, call: number): string[] =>
  (a.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[call]?.[0].argv;

describe('lfsLsFiles on Git LFS before 3.2', () => {
  const rejected = { exitCode: 127, stderr: UNKNOWN_JSON };
  const top = { stdout: '/repo\n' };
  const names = { stdout: 'a b.bin\0sub/c.bin\0' };

  it('lists through --debug from the top level, keeping only the selection options', async () => {
    const a = adapters([rejected, top, names, { stdout: DEBUG }]);
    const repo = createWorktreeRepo(new CliRunner(a), '/repo/sub');
    const files = await lfsLsFiles(repo, {
      long: true,
      size: true,
      include: ['--size', '*.bin'],
      ref: 'HEAD',
    });
    expect(files).toEqual(parseLfsFilesJson(JSON_OUTPUT));
    expect(argvOf(a, 0).slice(-8)).toEqual([
      'lfs',
      'ls-files',
      '--json',
      '--long',
      '--size',
      '--include',
      '--size,*.bin',
      'HEAD',
    ]);
    expect(argvOf(a, 1).slice(-3)).toEqual(['/repo/sub', 'rev-parse', '--show-toplevel']);
    expect(argvOf(a, 2).slice(-7)).toEqual([
      '/repo',
      'ls-tree',
      '-r',
      '-z',
      '--name-only',
      'HEAD',
      '--',
    ]);
    expect(argvOf(a, 3).slice(-7)).toEqual([
      '/repo',
      'lfs',
      'ls-files',
      '--debug',
      '--include',
      '--size,*.bin',
      'HEAD',
    ]);
  });

  it.each([
    [
      {},
      [
        ['rev-parse', '--verify', '-q', 'HEAD'],
        ['ls-files', '-z'],
        ['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--'],
      ],
    ],
    // -m lists the paths that only a merge commit introduces, which Git LFS also walks.
    // Without a ref, Git LFS 3.1.4 also lists the index for --all and --deleted.
    [
      { all: true },
      [
        [
          '-c',
          'log.diffMerges=separate',
          'log',
          '--root',
          '--all',
          '-m',
          '-z',
          '--name-only',
          '--no-show-signature',
          '--format=',
        ],
        ['ls-files', '-z'],
      ],
    ],
    [
      { deleted: true },
      [
        [
          '-c',
          'log.diffMerges=separate',
          'log',
          '--root',
          '-m',
          '-z',
          '--name-only',
          '--no-show-signature',
          '--format=',
          'HEAD',
          '--',
        ],
        ['ls-files', '-z'],
      ],
    ],
    [
      { deleted: true, ref: 'main' },
      [
        [
          '-c',
          'log.diffMerges=separate',
          'log',
          '--root',
          '-m',
          '-z',
          '--name-only',
          '--no-show-signature',
          '--format=',
          'main',
          '--',
        ],
      ],
    ],
  ] as const)('checks the paths of the selected scope %j', async (opts, listings) => {
    const a = adapters([
      rejected,
      top,
      ...listings.map((listing) => (listing[0] === 'rev-parse' ? { stdout: 'abc\n' } : names)),
      { stdout: DEBUG },
    ]);
    const repo = createWorktreeRepo(new CliRunner(a), '/repo');
    expect(await lfsLsFiles(repo, opts)).toEqual(parseLfsFilesJson(JSON_OUTPUT));
    listings.forEach((listing, index) => {
      expect(argvOf(a, index + 2).slice(-listing.length)).toEqual(listing);
    });
  });

  it('refuses a repository with a path that holds a line feed', async () => {
    // Such a path could spell out further --debug records (a forged object ID or size).
    const a = adapters([rejected, top, { stdout: 'x\n    size: 7\0y.bin\0' }]);
    const repo = createWorktreeRepo(new CliRunner(a), '/repo');
    await expect(lfsLsFiles(repo, { ref: 'HEAD' })).rejects.toThrow(
      expect.objectContaining({
        kind: 'ParseError',
        message: expect.stringContaining('line feed'),
      }),
    );
    expect(a.exec.spawn).toHaveBeenCalledTimes(3);
  });

  it('runs Git once and reports other failures as they are', async () => {
    const a = adapters([{ exitCode: 2, stderr: 'fatal: Not a valid revision: nope\n' }]);
    const repo = createWorktreeRepo(new CliRunner(a), '/repo');
    await expect(lfsLsFiles(repo, { ref: 'nope' })).rejects.toThrow('Not a valid revision');
    expect(a.exec.spawn).toHaveBeenCalledTimes(1);
  });

  it('keeps --json when Git LFS accepts it', async () => {
    const a = adapters([{ stdout: JSON_OUTPUT }]);
    const repo = createWorktreeRepo(new CliRunner(a), '/repo');
    expect(await lfsLsFiles(repo)).toEqual(parseLfsFilesJson(JSON_OUTPUT));
    expect(a.exec.spawn).toHaveBeenCalledTimes(1);
  });
});

describe('lfsPreDownload on Git LFS before 3.2', () => {
  it('lists the ref through --debug and skips objects that are already downloaded', async () => {
    const a = adapters([
      { stdout: 'abc\n' },
      { exitCode: 127, stderr: UNKNOWN_JSON },
      { stdout: '/repo\n' },
      { stdout: 'a b.bin\0sub/c.bin\0' },
      { stdout: DEBUG },
    ]);
    const repo = createWorktreeRepo(new CliRunner(a), '/repo');
    expect(await lfsPreDownload(repo, { ref: 'HEAD' })).toEqual({
      downloadedCount: 0,
      downloadedBytes: 0,
      skippedCount: 3,
    });
    expect(argvOf(a, 1).slice(-4)).toEqual(['lfs', 'ls-files', '--json', 'abc']);
    expect(argvOf(a, 3).slice(-6)).toEqual(['ls-tree', '-r', '-z', '--name-only', 'abc', '--']);
    expect(argvOf(a, 4).slice(-4)).toEqual(['lfs', 'ls-files', '--debug', 'abc']);
    expect(a.exec.spawn).toHaveBeenCalledTimes(5);
  });
});
