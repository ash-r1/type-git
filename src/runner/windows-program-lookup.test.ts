/**
 * On Windows, a bare program name is looked up when the process starts. The runner gives Git the
 * repository directory as its working directory, so these tests place a stand-in `git.exe` (a
 * copy of `hostname.exe`, which only prints the host name) in that directory and check that the
 * Git from PATH still runs.
 */

import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { NodeExecAdapter } from '../adapters/node/exec.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { BareRepo, WorktreeRepo } from '../core/repo.js';
import { GitError } from '../core/types.js';

describe.skipIf(process.platform !== 'win32')('program lookup on Windows', () => {
  let dir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let bare: BareRepo;

  beforeAll(async () => {
    git = { runtime: createNodeAdapters() };
    dir = await mkdtemp(join(tmpdir(), 'type-git-lookup-'));
    const standIn = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'hostname.exe');
    repo = await tg.init(git, join(dir, 'repo'));
    await copyFile(standIn, join(dir, 'repo', 'git.exe'));
    bare = await tg.init(git, join(dir, 'bare.git'), { bare: true });
    await copyFile(standIn, join(dir, 'bare.git', 'git.exe'));
  });

  afterAll(async () => {
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('records which program the Node adapter itself starts for a bare name', async () => {
    // The adapter alone, without the runner's lookup: logged for the record, not asserted.
    const result = await new NodeExecAdapter().spawn({
      argv: ['git', '--version'],
      cwd: join(dir, 'repo'),
    });
    console.log(`[platform-probe] node adapter, git.exe in cwd: ${JSON.stringify(result.stdout)}`);
  });

  it('runs Git from PATH for a worktree repository', async () => {
    const result = await tg.raw(repo, ['--version']);
    expect(result.stdout).toMatch(/^git version /);
    await expect(tg.status(repo)).resolves.toBeDefined();
  });

  it('runs Git from PATH for a bare repository', async () => {
    const result = await tg.raw(bare, ['--version']);
    expect(result.stdout).toMatch(/^git version /);
  });

  it('does not look Git up in the repository directory when PATH has none', async () => {
    const empty = join(dir, 'empty');
    await mkdir(empty, { recursive: true });
    // Without a Git on PATH the spawn fails instead of starting the repository's git.exe.
    await expect(tg.raw(repo, ['--version'], { env: { PATH: empty } })).rejects.toBeInstanceOf(
      GitError,
    );
  });
});
