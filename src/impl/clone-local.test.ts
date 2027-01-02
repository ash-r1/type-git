/**
 * Real-Git tests for clone's `local` option: `'no'` passes `--no-local`, so Git fetches the
 * objects of a local path over the transport into a pack instead of copying the object directory;
 * `false` and leaving it out keep Git's default copy.
 */

import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters, SpawnOptions, StreamHandler } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import type { CloneOpts } from '../core/git.js';
import type { WorktreeRepo } from '../core/repo.js';
import { clone } from '../functions/git/clone.js';
import { raw } from '../functions/repository.js';

describe('clone local option', () => {
  let tempDir: string;
  let git: GitContext;
  let source: string;
  let counter = 0;
  let argvs: string[][] = [];

  function recording(): RuntimeAdapters {
    const real = createNodeAdapters();
    return {
      ...real,
      exec: {
        ...real.exec,
        getCapabilities: () => real.exec.getCapabilities(),
        spawn: (options: SpawnOptions, handlers?: StreamHandler) => {
          argvs.push([...options.argv]);
          return real.exec.spawn(options, handlers);
        },
        spawnBytes: undefined,
        spawnStreaming: undefined,
      },
    } as RuntimeAdapters;
  }

  async function run(repo: WorktreeRepo, argv: string[]): Promise<void> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
  }

  /** Clones `source` and returns the clone's path and the local-clone flags of its argv. */
  async function cloned(opts: CloneOpts): Promise<{ dir: string; flags: string[] }> {
    counter += 1;
    const dir = join(tempDir, `clone-${counter}`);
    argvs = [];
    await clone(git, source, dir, opts);
    const argv = argvs.find((words) => words.includes('clone')) ?? [];
    return { dir, flags: argv.filter((word) => word === '--local' || word === '--no-local') };
  }

  const packs = (dir: string): string[] =>
    readdirSync(join(dir, '.git', 'objects', 'pack')).filter((name) => name.endsWith('.pack'));

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-clone-local-'));
    const env = {
      HOME: tempDir,
      XDG_CONFIG_HOME: join(tempDir, 'xdg'),
      GIT_CONFIG_NOSYSTEM: '1',
    };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n' +
        '[maintenance]\n\tauto = false\n[gc]\n\tauto = 0\n',
    );
    git = { runtime: recording(), env };
    source = join(tempDir, 'source');
    const repo = (await initRepo(git, source, { initialBranch: 'main' })) as WorktreeRepo;
    // Two commits of loose objects: a local clone copies them as they are, a transport packs them.
    for (const n of [1, 2]) {
      await writeFile(join(source, `f${n}`), `file ${n}\n`);
      await run(repo, ['add', '.']);
      await run(repo, ['commit', '-q', '-m', `commit ${n}`]);
    }
  }, 60_000);

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('copies the object directory when local is left out, false or true', async () => {
    for (const [opts, flags] of [
      [{}, []],
      [{ local: false }, []],
      [{ local: true }, ['--local']],
    ] as const) {
      const result = await cloned(opts);
      expect(result.flags, JSON.stringify(opts)).toEqual(flags);
      expect(packs(result.dir), JSON.stringify(opts)).toEqual([]);
    }
  });

  it("fetches over the transport into a pack with local: 'no'", async () => {
    const result = await cloned({ local: 'no' });
    expect(result.flags).toEqual(['--no-local']);
    expect(packs(result.dir)).toHaveLength(1);
  });

  it("lets depth apply with local: 'no', which a local clone ignores", async () => {
    const local = await cloned({ depth: 1 });
    expect(existsSync(join(local.dir, '.git', 'shallow'))).toBe(false);
    const transport = await cloned({ local: 'no', depth: 1 });
    expect(existsSync(join(transport.dir, '.git', 'shallow'))).toBe(true);
  });

  it("passes shared along with local: 'no', where Git borrows no objects", async () => {
    const alternates = (dir: string): boolean =>
      existsSync(join(dir, '.git', 'objects', 'info', 'alternates'));
    const local = await cloned({ shared: true });
    expect(alternates(local.dir)).toBe(true);
    const transport = await cloned({ local: 'no', shared: true });
    expect(transport.flags).toEqual(['--no-local']);
    expect(alternates(transport.dir)).toBe(false);
    expect(packs(transport.dir)).toHaveLength(1);
  });
});
