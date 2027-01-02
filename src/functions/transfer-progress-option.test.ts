/**
 * Real-Git tests for the `progress` option of clone, fetch, pull and push, and for the callbacks
 * asking for it: Git reports transfer progress to a pipe only with --progress.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters, SpawnOptions, StreamHandler } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import type { ExecOpts, GitProgress } from '../core/types.js';
import { fetch } from './fetch.js';
import { clone } from './git/clone.js';
import { openRepo } from './git/open.js';
import { pull } from './pull.js';
import { push } from './push.js';
import { raw } from './repository.js';

// More objects than transfer.unpackLimit (100), so the receiving side keeps the pack and
// reports "Receiving objects".
const FILES = 150;
/** The progress option and callbacks, as each function takes them. */
type ProgressCase = Pick<ExecOpts, 'onProgress' | 'onLfsProgress'> & { progress?: boolean };

const TRANSFER: string[] = ['Receiving objects', 'Writing objects'];

describe('progress option of clone, fetch, pull and push', () => {
  let tempDir: string;
  let git: GitContext;
  let origin: string;
  let counter = 0;

  async function run(repo: WorktreeRepo, argv: string[]): Promise<void> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
  }

  function phases(): { onProgress: (progress: GitProgress) => void; seen: Set<string> } {
    const seen = new Set<string>();
    return { onProgress: (progress) => seen.add(progress.phase), seen };
  }

  const transferred = (seen: Set<string>): string[] => TRANSFER.filter((phase) => seen.has(phase));

  function next(): string {
    counter += 1;
    return join(tempDir, `repo-${counter}`);
  }

  /** An empty repository with `origin` as its remote, so fetch and pull transfer every object. */
  async function emptyClone(): Promise<WorktreeRepo> {
    const repo = (await initRepo(git, next(), { initialBranch: 'main' })) as WorktreeRepo;
    await run(repo, ['remote', 'add', 'origin', origin]);
    return repo;
  }

  /** A repository holding commits `origin` lacks, so a push transfers objects. */
  async function ahead(): Promise<WorktreeRepo> {
    const repo = (await initRepo(git, next(), { initialBranch: 'main' })) as WorktreeRepo;
    for (let i = 1; i <= FILES; i++) {
      await writeFile(join(repo.workdir, `p${i}`), `push ${counter} ${i}\n`);
    }
    await run(repo, ['add', '.']);
    await run(repo, ['commit', '-q', '-m', 'ahead']);
    const bare = `${next()}.git`;
    await raw(git, ['init', '-q', '--bare', bare]);
    await run(repo, ['remote', 'add', 'target', bare]);
    return repo;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-transfer-progress-'));
    const env = {
      HOME: tempDir,
      XDG_CONFIG_HOME: join(tempDir, 'xdg'),
      GIT_CONFIG_NOSYSTEM: '1',
      // Git reports progress only after two seconds by default.
      GIT_PROGRESS_DELAY: '0',
    };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    const source = (await initRepo(git, join(tempDir, 'source'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    for (let i = 1; i <= FILES; i++) {
      await writeFile(join(source.workdir, `f${i}`), `file ${i}\n`);
    }
    await run(source, ['add', '.']);
    await run(source, ['commit', '-q', '-m', 'base']);
    origin = join(tempDir, 'origin.git');
    await raw(git, ['clone', '-q', '--bare', source.workdir, origin]);
  }, 120_000);

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('clone reports the transfer with onProgress, and not with progress: false', async () => {
    // A file URL: a clone of a local path copies the objects without a transfer.
    const url = pathToFileURL(origin).href;
    const on = phases();
    await clone(git, url, next(), { onProgress: on.onProgress });
    expect(transferred(on.seen)).toEqual(['Receiving objects']);

    const off = phases();
    await clone(git, url, next(), { progress: false, onProgress: off.onProgress });
    expect(transferred(off.seen)).toEqual([]);
    expect(off.seen).toContain('Updating files');
  });

  it('fetch reports the transfer with onProgress, and not with progress: false', async () => {
    const on = phases();
    await fetch(await emptyClone(), { remote: 'origin', onProgress: on.onProgress });
    expect(transferred(on.seen)).toEqual(['Receiving objects']);

    // With quiet, Git still reports the remote's progress but not receiving objects.
    const quiet = phases();
    await fetch(await emptyClone(), {
      remote: 'origin',
      quiet: true,
      onProgress: quiet.onProgress,
    });
    expect(transferred(quiet.seen)).toEqual([]);
    expect(quiet.seen).toContain('remote: Counting objects');

    const off = phases();
    await fetch(await emptyClone(), {
      remote: 'origin',
      progress: false,
      onProgress: off.onProgress,
    });
    expect(transferred(off.seen)).toEqual([]);
  });

  it('pull reports the transfer with onProgress, and not with progress: false', async () => {
    const on = phases();
    await pull(await emptyClone(), {
      remote: 'origin',
      refspec: 'main',
      onProgress: on.onProgress,
    });
    expect(transferred(on.seen)).toEqual(['Receiving objects']);

    const off = phases();
    await pull(await emptyClone(), {
      remote: 'origin',
      refspec: 'main',
      progress: false,
      onProgress: off.onProgress,
    });
    expect(transferred(off.seen)).toEqual([]);

    const rebase = phases();
    await pull(await emptyClone(), {
      remote: 'origin',
      refspec: 'main',
      rebase: true,
      progress: false,
      onProgress: rebase.onProgress,
    });
    expect(transferred(rebase.seen)).toEqual([]);
  });

  it('push reports the transfer with onProgress, also with quiet, and not with false', async () => {
    const on = phases();
    await push(await ahead(), {
      remote: 'target',
      refspec: 'main',
      quiet: true,
      onProgress: on.onProgress,
    });
    expect(transferred(on.seen)).toEqual(['Writing objects']);

    const off = phases();
    await push(await ahead(), {
      remote: 'target',
      refspec: 'main',
      progress: false,
      onProgress: off.onProgress,
    });
    expect(transferred(off.seen)).toEqual([]);
  });

  /** The argv each option builds, recorded by a runtime that runs Git. */
  describe('argv', () => {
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

    /** The progress flags of the last Git run whose subcommand is `command`. */
    const flags = (command: string): string[] =>
      ([...argvs].reverse().find((argv) => argv.includes(command)) ?? []).filter(
        (word) => word === '--progress' || word === '--no-progress',
      );

    async function recorded(repo: WorktreeRepo): Promise<WorktreeRepo> {
      const opened = await openRepo({ ...git, runtime: recording() }, repo.workdir);
      argvs = [];
      return opened as WorktreeRepo;
    }

    const lfs = { onLfsProgress: () => undefined };
    const progress = { onProgress: () => undefined };

    it('clone', async () => {
      const ctx: GitContext = { ...git, runtime: recording() };
      const cases: [ProgressCase, string[]][] = [
        [{}, []],
        [progress, ['--progress']],
        [lfs, ['--progress']],
        [{ progress: true }, ['--progress']],
        [{ progress: false, ...progress, ...lfs }, ['--no-progress']],
      ];
      for (const [opts, expected] of cases) {
        argvs = [];
        await clone(ctx, origin, next(), opts);
        expect(flags('clone'), JSON.stringify(opts)).toEqual(expected);
      }
    });

    it('fetch passes --progress for onProgress only, as before', async () => {
      const repo = await recorded(await emptyClone());
      const cases: [ProgressCase, string[]][] = [
        [{}, []],
        [progress, ['--progress']],
        [lfs, []],
        [{ progress: true }, ['--progress']],
        [{ progress: false, ...progress }, ['--no-progress']],
      ];
      for (const [opts, expected] of cases) {
        await fetch(repo, { remote: 'origin', ...opts });
        expect(flags('fetch'), JSON.stringify(opts)).toEqual(expected);
      }
    });

    it('pull', async () => {
      const repo = await recorded(await emptyClone());
      const cases: [ProgressCase, string[]][] = [
        [{}, []],
        [progress, ['--progress']],
        [lfs, ['--progress']],
        [{ progress: true }, ['--progress']],
        [{ progress: false, ...progress, ...lfs }, ['--no-progress']],
      ];
      for (const [opts, expected] of cases) {
        await pull(repo, { remote: 'origin', refspec: 'main', ...opts });
        expect(flags('pull'), JSON.stringify(opts)).toEqual(expected);
      }
    });

    it('push', async () => {
      const repo = await recorded(await ahead());
      const cases: [ProgressCase, string[]][] = [
        [{}, []],
        [progress, ['--progress']],
        [lfs, ['--progress']],
        [{ progress: true }, ['--progress']],
        [{ progress: false, ...progress, ...lfs }, ['--no-progress']],
      ];
      for (const [opts, expected] of cases) {
        await push(repo, { remote: 'target', refspec: 'main', ...opts });
        expect(flags('push'), JSON.stringify(opts)).toEqual(expected);
      }
    });
  });
});
