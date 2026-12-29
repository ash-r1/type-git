/**
 * The `*Ex` functions run several Git processes and await between them. Each reads its options
 * once, so a caller that changes the options object while the call runs does not change the
 * later processes.
 */
import { describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import type { RuntimeAdapters, SpawnOptions } from '../core/adapters.js';
import { createBareRepo, createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

type Spawn = { argv: string[]; marker: string | undefined };

/** A runtime that records each process and calls `afterFirst` once the first one has run. */
function runtime(
  spawned: Spawn[],
  afterFirst: () => void,
  stdout: string | ((argv: string[]) => string) = '',
): RuntimeAdapters {
  return {
    exec: {
      getCapabilities: () => ({}),
      spawn: async (options: SpawnOptions) => {
        spawned.push({ argv: [...options.argv], marker: options.env?.MARKER });
        if (spawned.length === 1) {
          afterFirst();
        }
        const out = typeof stdout === 'string' ? stdout : stdout(options.argv);
        return { stdout: out, stderr: '', exitCode: 0, aborted: false };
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
          // Each process gets output it can be read from: a root commit with no file changes.
          (argv) =>
            argv.includes('diff-tree')
              ? ''
              : argv.includes('log')
                ? 'm\n'
                : argv.includes('symbolic-ref')
                  ? 'main\n'
                  : 'abc\n',
        ),
      ),
      '/repo',
    );
    const result = await tg.commitEx(repo, { message: 'm', env });
    expect(result).toMatchObject({ hash: 'abc', branch: 'main' });
    expect(spawned.at(-1)?.argv).toContain('log');
    expect(spawned.map(({ marker }) => marker)).toEqual(spawned.map(() => 'before'));
  });

  it('commitEx reads an env getter once', async () => {
    const spawned: Spawn[] = [];
    let reads = 0;
    const repo = createWorktreeRepo(
      new CliRunner(
        runtime(
          spawned,
          () => undefined,
          (argv) => (argv.includes('diff-tree') ? '' : argv.includes('log') ? 'm\n' : 'abc\n'),
        ),
      ),
      '/repo',
    );
    await tg.commitEx(repo, {
      message: 'm',
      get env() {
        reads += 1;
        return { MARKER: `read ${reads}` };
      },
    });
    expect(reads).toBe(1);
    expect(spawned.map(({ marker }) => marker)).toEqual(spawned.map(() => 'read 1'));
  });

  it('branchDeleteEx', async () => {
    const spawned: Spawn[] = [];
    const env = { MARKER: 'before' };
    const opts = { env, force: false };
    // HEAD points to main; the branch deleted is another one, so every probe runs.
    const answers: Record<string, string> = {
      'symbolic-ref': 'refs/heads/main\n',
      'check-ref-format': 'other\n',
      'for-each-ref': 'refs/heads/other\n',
    };
    const repo = createBareRepo(
      new CliRunner({
        exec: {
          getCapabilities: () => ({}),
          spawn: async (options: SpawnOptions) => {
            spawned.push({ argv: [...options.argv], marker: options.env?.MARKER });
            if (spawned.length === 1) {
              env.MARKER = 'after';
              opts.force = true;
            }
            const command = options.argv.find((word) => answers[word] !== undefined);
            const exitCode = options.argv.includes('--no-recurse') && spawned.length > 3 ? 1 : 0;
            return {
              stdout: command === undefined ? '' : (answers[command] as string),
              stderr: '',
              exitCode,
              aborted: false,
            };
          },
        },
        fs: { createTempFile: async () => '/tmp/t', deleteFile: async () => undefined },
      } as unknown as RuntimeAdapters),
      '/repo.git',
    );
    await tg.branchDeleteEx(repo, 'other', opts);
    expect(spawned.length).toBeGreaterThan(2);
    expect(spawned.map(({ marker }) => marker)).toEqual(spawned.map(() => 'before'));
    const last = spawned[spawned.length - 1]?.argv ?? [];
    expect(last).toEqual(expect.arrayContaining(['branch', '-d', 'other']));
    expect(last).not.toContain('-D');
  });
});
