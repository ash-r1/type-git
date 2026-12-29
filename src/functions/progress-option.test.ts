/**
 * Real-Git tests for the `progress` option of switch, checkout and merge, and for `onProgress`
 * asking for it: Git reports progress to a pipe only with --progress.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, type GitProgress } from '../core/types.js';
import { checkout } from './checkout.js';
import { init } from './git/init.js';
import { merge } from './merge.js';
import { raw } from './repository.js';
import { switchBranch } from './switch.js';

const FILES = 300;

describe('progress option of switch, checkout and merge', () => {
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
    const repo = (await init(git, join(tempDir, `repo-${counter}`), {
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
    for (let i = 1; i <= FILES; i++) {
      await run(repo, ['mv', `f${i}`, `r${i}`]);
      await writeFile(join(repo.workdir, `r${i}`), `${lines(i)}renamed\n`);
    }
    await run(repo, ['commit', '-q', '-a', '-m', 'ren']);
    await run(repo, ['checkout', '-q', 'edit']);
    await writeAll(repo, (i) => `edited\n${lines(i)}`);
    await run(repo, ['commit', '-q', '-a', '-m', 'edit']);
    await run(repo, ['checkout', '-q', 'main']);
    return repo;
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
  });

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

  it('checkout by path passes --progress, which Git uses only for delayed filters', async () => {
    const repo = await fixture();
    await rm(join(repo.workdir, 'f1'));
    const progress = phases();
    await checkout(repo, ['f1'], { onProgress: progress.onProgress });
    expect(progress.seen.size).toBe(0);
    await checkout(repo, ['f1'], { progress: true, quiet: true });
  });

  it('merge reports rename detection with onProgress, and not with progress: false', async () => {
    const repo = await fixture();
    await run(repo, ['checkout', '-q', 'edit']);
    const progress = phases();
    await merge(repo, 'ren', { message: 'merge', onProgress: progress.onProgress });
    expect(progress.seen).toContain('Performing inexact rename detection');

    await run(repo, ['reset', '-q', '--hard', 'edit']);
    const off = phases();
    await merge(repo, 'ren', { message: 'merge', progress: false, onProgress: off.onProgress });
    expect(off.seen).not.toContain('Performing inexact rename detection');
  });

  it('merge reports updating files whatever progress says', async () => {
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
  });
});
