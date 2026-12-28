/**
 * The `*Ex` functions run several Git processes and await between them. Each reads its options
 * once, so a caller that changes the options object while the call runs does not change the
 * later processes.
 */
import { describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import type { RuntimeAdapters, SpawnOptions } from '../core/adapters.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

type Spawn = { argv: string[]; marker: string | undefined };

/** A runtime that records each process and calls `afterFirst` once the first one has run. */
function runtime(spawned: Spawn[], afterFirst: () => void, stdout = ''): RuntimeAdapters {
  return {
    exec: {
      getCapabilities: () => ({}),
      spawn: async (options: SpawnOptions) => {
        spawned.push({ argv: [...options.argv], marker: options.env?.MARKER });
        if (spawned.length === 1) {
          afterFirst();
        }
        return { stdout, stderr: '', exitCode: 0, aborted: false };
      },
    },
    fs: { createTempFile: async () => '/tmp/t', deleteFile: async () => undefined },
  } as unknown as RuntimeAdapters;
}

describe('the *Ex functions read their options once', () => {
  it('diffEx', async () => {
    const spawned: Spawn[] = [];
    const paths = ['a'];
    const env = { MARKER: 'before' };
    const opts = { paths, env, withPatch: true, reverse: false };
    const repo = createWorktreeRepo(
      new CliRunner(
        runtime(spawned, () => {
          paths.push('b');
          env.MARKER = 'after';
          opts.reverse = true;
        }),
      ),
      '/repo',
    );
    await tg.diffEx(repo, undefined, opts);
    expect(spawned).toHaveLength(3);
    for (const { argv, marker } of spawned) {
      expect(marker).toBe('before');
      expect(argv.slice(argv.indexOf('--') + 1)).toEqual(['a']);
      expect(argv).not.toContain('-R');
    }
  });

  it('mergeEx', async () => {
    const spawned: Spawn[] = [];
    const env = { MARKER: 'before' };
    const opts = { message: 'before', env };
    const repo = createWorktreeRepo(
      new CliRunner(
        runtime(
          spawned,
          () => {
            env.MARKER = 'after';
            opts.message = 'after';
          },
          'abc\n',
        ),
      ),
      '/repo',
    );
    await tg.mergeEx(repo, 'topic', opts);
    const merge = spawned.find(({ argv }) => argv.includes('merge'));
    expect(merge?.argv).toContain('before');
    expect(spawned.map(({ marker }) => marker)).toEqual(spawned.map(() => 'before'));
  });

  it('commitEx', async () => {
    const spawned: Spawn[] = [];
    const env = { MARKER: 'before' };
    const repo = createWorktreeRepo(
      new CliRunner(
        runtime(
          spawned,
          () => {
            env.MARKER = 'after';
          },
          'abc\n',
        ),
      ),
      '/repo',
    );
    await tg.commitEx(repo, { message: 'm', env }).catch(() => undefined);
    expect(spawned.length).toBeGreaterThan(1);
    expect(spawned.map(({ marker }) => marker)).toEqual(spawned.map(() => 'before'));
  });
});
