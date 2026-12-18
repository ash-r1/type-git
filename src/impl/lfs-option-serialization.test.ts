import { describe, expect, it, vi } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import { GitArgumentError } from '../core/types.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

function fixture(stdout = '') {
  const adapters = createNodeAdapters();
  const spawn = vi
    .spyOn(adapters.exec, 'spawn')
    .mockResolvedValue({ stdout, stderr: '', exitCode: 0, aborted: false });
  return { repo: createWorktreeRepo(new CliRunner(adapters), '/repo'), spawn };
}

describe('LFS option serialization and output contracts', () => {
  it('forwards conflict stages and destinations', async () => {
    const { repo, spawn } = fixture();
    await tg.lfsCheckout(repo, 'file.bin', { theirs: true, to: 'theirs.bin' });
    expect(spawn.mock.calls[0]![0].argv).toEqual(
      expect.arrayContaining(['lfs', 'checkout', '--theirs', '--to', 'theirs.bin', 'file.bin']),
    );
    await expect(tg.lfsCheckout(repo, 'file.bin', { ours: true } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(
      tg.lfsCheckout(repo, ['a', 'b'], { ours: true, to: 'out' } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(spawn).toHaveBeenCalledTimes(1);
  });

  it('refuses checkout patterns that wildmatch panics on in every directory', async () => {
    const { repo, spawn } = fixture();
    for (const pattern of [
      '[[:bogus:]]',
      'x[a-',
      './x[a-/',
      'a/../[[:x:]]',
      ' [[:x:]]',
      'ok,[[:x:]]',
      // Not a volume name: Go reads the second UTF-8 byte, which a non-ASCII first character fills.
      '\u00e9:[[:bogus:]]',
    ]) {
      await expect(tg.lfsCheckout(repo, pattern)).rejects.toBeInstanceOf(GitArgumentError);
      await expect(tg.lfsCheckout(repo, ['ok', pattern], { to: '' })).rejects.toBeInstanceOf(
        GitArgumentError,
      );
    }
    expect(spawn).not.toHaveBeenCalled();
    // A `..` below the top removes the bad component, or climbs out and back in through a
    // directory that filepath.Rel absorbs; a backslash, a leading slash and a volume name depend
    // on the platform; with --to the operand is the conflicted file, not a pattern.
    const accepted = [
      '[[:x:]]/..',
      '../[[:x:]]',
      'x\\[a-',
      '/[[:x:]]',
      'C:[[:x:]]',
      '\u00e9:ok',
      '[a-,b',
      '[[:ALPHA:]]',
      'a[',
    ];
    await tg.lfsCheckout(repo, accepted);
    await tg.lfsCheckout(repo, '[[:x:]]', { ours: true, to: 'out' });
    expect(spawn.mock.calls.map(([options]) => options.argv.slice(3))).toEqual([
      ['lfs', 'checkout', ...accepted],
      ['lfs', 'checkout', '--ours', '--to', 'out', '[[:x:]]'],
    ]);
  });

  it('forwards verify and preserves verified ownership including absent owners', async () => {
    const { repo, spawn } = fixture(
      JSON.stringify({
        ours: [
          {
            id: '1',
            path: 'a', // biome-ignore lint/style/useNamingConvention: upstream JSON key
            locked_at: '2025-01-01T00:00:00Z',
          },
        ],
        theirs: [
          {
            id: '2',
            path: 'b',
            owner: { name: 'Owner' },
            // biome-ignore lint/style/useNamingConvention: upstream JSON key
            locked_at: '2025-01-02T00:00:00Z',
          },
        ],
      }),
    );
    const locks = await tg.lfsLocks(repo, { verify: true, cached: true, limit: 0 });
    expect(spawn.mock.calls[0]![0].argv).toEqual(
      expect.arrayContaining(['--verify', '--cached', '--limit', '0']),
    );
    expect(locks.map(({ id, ours, owner }) => ({ id, ours, owner }))).toEqual([
      { id: '1', ours: true, owner: { name: '' } },
      { id: '2', ours: false, owner: { name: 'Owner' } },
    ]);
    await expect(tg.lfsLocks(repo, { verify: true, local: true } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(tg.lfsLocks(repo, { cached: true, limit: 1 })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    expect(spawn).toHaveBeenCalledTimes(1);
  });

  it('handles empty lock JSON arrays and null', async () => {
    for (const json of ['[]', 'null', '{"ours":null,"theirs":null}']) {
      expect(await tg.lfsLocks(fixture(json).repo)).toEqual([]);
    }
  });

  it('forwards migrate flags in their own modes and combines filter arrays', async () => {
    const { repo, spawn } = fixture();
    await tg.lfsMigrateInfo(repo, {
      include: ['*.bin', '*.dat'],
      unit: 'tib',
      pointers: 'follow',
      top: 2,
      refs: ['main'],
    });
    expect(spawn.mock.calls[0]![0].argv).toEqual(
      expect.arrayContaining([
        '--include=*.bin,*.dat',
        '--unit=tib',
        '--pointers=follow',
        '--top=2',
        '--',
        'main',
      ]),
    );
    await tg.lfsMigrateImport(repo, {
      noRewrite: true,
      files: ['a.bin'],
      message: 'Migrate file',
      objectMap: 'map.csv',
    });
    expect(spawn.mock.calls[1]![0].argv).toEqual(
      expect.arrayContaining([
        '--no-rewrite',
        '--message=Migrate file',
        '--object-map=map.csv',
        '--',
        'a.bin',
      ]),
    );
    await tg.lfsMigrateExport(repo, {
      include: '*.bin',
      objectMap: 'export.csv',
      remote: 'origin',
    });
    expect(spawn.mock.calls[2]![0].argv).toEqual(
      expect.arrayContaining(['--object-map=export.csv', '--remote=origin']),
    );
    await expect(tg.lfsMigrateImport(repo, { top: 3 } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(
      tg.lfsMigrateExport(repo, { include: '*.bin', fixup: true } as never),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(spawn).toHaveBeenCalledTimes(3);
  });
});
