/**
 * Real-Git tests for the `progress` option of switch, checkout and merge, and for `onProgress`
 * asking for it: Git reports progress to a pipe only with --progress.
 */

import { cp, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters, SpawnOptions, StreamHandler } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, type GitProgress, type LfsProgress } from '../core/types.js';
import { checkout } from './checkout.js';
import { mergeEx } from './extended/merge.js';
import { openRepo } from './git/open.js';
import { merge } from './merge.js';
import { raw } from './repository.js';
import { switchBranch } from './switch.js';

const FILES = 300;

// Each test copies a 300-file repository and runs Git on it, which can pass the default 30 s on a
// busy Windows runner.
describe('progress option of switch, checkout and merge', { timeout: 120_000 }, () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;

  async function run(repo: WorktreeRepo, argv: string[]): Promise<void> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
  }

  async function writeAll(repo: WorktreeRepo, content: (i: number) => string): Promise<void> {
    for (let i = 1; i <= FILES; i++) {
      await writeFile(join(repo.workdir, `f${i}`), content(i));
    }
  }

  /**
   * `main` and `edit` share `base`; `side` changes every file, `ren` renames and edits them, and
   * `edit` edits them too, so merging `ren` into `edit` detects renames.
   */
  async function fixture(): Promise<WorktreeRepo> {
    counter += 1;
    const dir = join(tempDir, `repo-${counter}`);
    await cp(join(tempDir, 'template'), dir, { recursive: true });
    return (await openRepo(git, dir)) as WorktreeRepo;
  }

  /** Built once and copied per test: building it runs many processes, which is slow on Windows. */
  async function template(): Promise<void> {
    const repo = (await initRepo(git, join(tempDir, 'template'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    const lines = (i: number): string =>
      Array.from({ length: 20 }, (_, n) => `line ${n} of file ${i}\n`).join('');
    await writeAll(repo, lines);
    await run(repo, ['add', '.']);
    await run(repo, ['commit', '-q', '-m', 'base']);
    await run(repo, ['branch', 'edit']);
    await run(repo, ['checkout', '-q', '-b', 'side']);
    await writeAll(repo, (i) => `side ${i}\n`);
    await run(repo, ['commit', '-q', '-a', '-m', 'side']);
    await run(repo, ['checkout', '-q', '-b', 'ren', 'main']);
    // Renamed on disk and staged once: a `git mv` per file is slow where spawning is (Windows).
    for (let i = 1; i <= FILES; i++) {
      await unlink(join(repo.workdir, `f${i}`));
      await writeFile(join(repo.workdir, `r${i}`), `${lines(i)}renamed\n`);
    }
    await run(repo, ['add', '-A']);
    await run(repo, ['commit', '-q', '-m', 'ren']);
    await run(repo, ['checkout', '-q', 'edit']);
    await writeAll(repo, (i) => `edited\n${lines(i)}`);
    await run(repo, ['commit', '-q', '-a', '-m', 'edit']);
    await run(repo, ['checkout', '-q', 'main']);
  }

  function phases(): { onProgress: (progress: GitProgress) => void; seen: Set<string> } {
    const seen = new Set<string>();
    return { onProgress: (progress) => seen.add(progress.phase), seen };
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-progress-option-'));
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
    await template();
  }, 120_000);

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('switchBranch reports updating files with onProgress, also with quiet', async () => {
    const repo = await fixture();
    const progress = phases();
    await switchBranch(repo, 'side', { onProgress: progress.onProgress });
    expect(progress.seen).toContain('Updating files');

    const quiet = phases();
    await switchBranch(repo, 'main', { quiet: true, onProgress: quiet.onProgress });
    expect(quiet.seen).toContain('Updating files');
  });

  it('switchBranch reports nothing with progress: false', async () => {
    const repo = await fixture();
    const progress = phases();
    await switchBranch(repo, 'side', { progress: false, onProgress: progress.onProgress });
    expect(progress.seen.size).toBe(0);
  });

  it('checkout reports updating files when switching branches', async () => {
    const repo = await fixture();
    const progress = phases();
    await checkout(repo, 'side', { onProgress: progress.onProgress });
    expect(progress.seen).toContain('Updating files');

    const off = phases();
    await checkout(repo, 'main', { progress: false, onProgress: off.onProgress });
    expect(off.seen.size).toBe(0);
  });

  it('checkout by path reports nothing for files no filter delays', async () => {
    const repo = await fixture();
    await rm(join(repo.workdir, 'f1'));
    const progress = phases();
    await checkout(repo, ['f1'], { onProgress: progress.onProgress });
    expect(progress.seen.size).toBe(0);
  });

  it('a true merge reports no updating files', async () => {
    const repo = await fixture();
    await run(repo, ['commit', '-q', '--allow-empty', '-m', 'diverge']);
    const progress = phases();
    await merge(repo, 'side', { message: 'merge', onProgress: progress.onProgress });
    expect(progress.seen).not.toContain('Updating files');
  });

  it('mergeEx reports rename detection with onProgress', async () => {
    const repo = await fixture();
    await run(repo, ['checkout', '-q', 'edit']);
    const progress = phases();
    await mergeEx(repo, 'ren', { message: 'merge', onProgress: progress.onProgress });
    expect(progress.seen).toContain('Performing inexact rename detection');
  });

  /**
   * The argv each option builds, and whether the callbacks reach the runner: a runtime that runs
   * Git, records the argv, and feeds a delayed filter's progress line to the runner when it asks
   * for stderr (Git prints that line for files a filter such as Git LFS delays).
   */
  describe('argv and callbacks', () => {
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
            handlers?.onStderr?.('Filtering content: 100% (1/1), 6 bytes | 1.00 KiB/s, done.\n');
            return real.exec.spawn(options, handlers);
          },
          spawnBytes: undefined,
          spawnStreaming: undefined,
        },
      } as RuntimeAdapters;
    }

    async function recorded(): Promise<WorktreeRepo> {
      const repo = await fixture();
      const ctx: GitContext = { ...git, runtime: recording() };
      const opened = await openRepo(ctx, repo.workdir);
      argvs = [];
      return opened;
    }

    const flags = (): string[] =>
      (argvs.at(-1) ?? []).filter((word) => word === '--progress' || word === '--no-progress');

    function lfsSpy(): { onLfsProgress: (progress: LfsProgress) => void; calls: LfsProgress[] } {
      const calls: LfsProgress[] = [];
      return { onLfsProgress: (progress) => calls.push(progress), calls };
    }

    it('switchBranch and checkout pass --progress for onLfsProgress alone and call it', async () => {
      const repo = await recorded();
      const lfs = lfsSpy();
      await switchBranch(repo, 'side', { onLfsProgress: lfs.onLfsProgress });
      expect(flags()).toEqual(['--progress']);
      expect(lfs.calls.length).toBeGreaterThan(0);

      const again = lfsSpy();
      await checkout(repo, 'main', { onLfsProgress: again.onLfsProgress });
      expect(flags()).toEqual(['--progress']);
      expect(again.calls.length).toBeGreaterThan(0);

      const byPath = lfsSpy();
      await checkout(repo, ['f1'], { onLfsProgress: byPath.onLfsProgress });
      expect(flags()).toEqual(['--progress']);
      expect(byPath.calls.length).toBeGreaterThan(0);
    });

    it('progress: true passes --progress without a callback, and false wins over one', async () => {
      const repo = await recorded();
      await switchBranch(repo, 'side', { progress: true });
      expect(flags()).toEqual(['--progress']);
      await checkout(repo, 'main', { progress: true });
      expect(flags()).toEqual(['--progress']);
      await checkout(repo, ['f1'], { progress: true });
      expect(flags()).toEqual(['--progress']);
      await checkout(repo, ['f1'], { progress: false, onProgress: () => undefined });
      expect(flags()).toEqual(['--no-progress']);
      await switchBranch(repo, 'side', {});
      expect(flags()).toEqual([]);
    });

    it('merge passes --progress for onProgress only, and still calls onLfsProgress', async () => {
      const repo = await recorded();
      const lfs = lfsSpy();
      await merge(repo, 'side', { onLfsProgress: lfs.onLfsProgress });
      expect(flags()).toEqual([]);
      expect(lfs.calls.length).toBeGreaterThan(0);
    });
  });

  it('merge reports rename detection with onProgress, and not with progress: false', async () => {
    const repo = await fixture();
    await run(repo, ['checkout', '-q', 'edit']);
    const progress = phases();
    await merge(repo, 'ren', { message: 'merge', onProgress: progress.onProgress });
    expect(progress.seen).toContain('Performing inexact rename detection');

    // Back to edit before the merge, so the second merge detects the renames again.
    await run(repo, ['reset', '-q', '--hard', 'HEAD^1']);
    const off = phases();
    await merge(repo, 'ren', { message: 'merge', progress: false, onProgress: off.onProgress });
    expect(off.seen).not.toContain('Performing inexact rename detection');
  });

  it('a fast-forward merge reports updating files whatever progress says', async () => {
    const repo = await fixture();
    const progress = phases();
    await merge(repo, 'side', { progress: false, onProgress: progress.onProgress });
    expect(progress.seen).toContain('Updating files');
  });

  it('merge control forms pass no --progress, which Git refuses with them', async () => {
    const repo = await fixture();
    await writeFile(join(repo.workdir, 'f1'), 'conflict\n');
    await run(repo, ['commit', '-q', '-a', '-m', 'conflict']);
    await expect(merge(repo, 'side', { message: 'merge' })).rejects.toThrow();
    const progress = phases();
    await merge(repo, { abort: true, onProgress: progress.onProgress });
    // @ts-expect-error -- Git refuses --progress with --abort
    await expect(merge(repo, { abort: true, progress: true })).rejects.toThrow(GitArgumentError);
    // @ts-expect-error -- and --no-progress
    await expect(merge(repo, { abort: true, progress: false })).rejects.toThrow(GitArgumentError);
    await expect(
      // @ts-expect-error -- and either with --continue
      mergeEx(repo, { continue: true, progress: true }),
    ).rejects.toThrow(GitArgumentError);
  });
});
