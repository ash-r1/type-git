/**
 * Command functions run against the state a repository registers, so they and the class methods
 * that delegate to them share one runner, context and LFS mode.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { createGit } from '../impl/git-impl.js';
import { repoStateOf } from '../internal/repo-state.js';
import { add } from './add.js';
import { branchCreate, branchCurrent, branchList } from './branch.js';
import { commit } from './commit.js';
import { diff, hasDiff } from './diff.js';
import { log } from './log.js';
import { status } from './status.js';

describe('command functions', () => {
  let tempDir: string;
  let repo: WorktreeRepo;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-functions-'));
    const git = await createGit({ adapters: createNodeAdapters() });
    repo = await git.init(join(tempDir, 'repo'), { initialBranch: 'main' });
    await repo.raw(['config', 'user.email', 'test@example.com']);
    await repo.raw(['config', 'user.name', 'Test User']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('runs on a repository that type-git opened', async () => {
    await writeFile(join(repo.workdir, 'a.txt'), 'a\n');
    expect((await status(repo)).entries).toEqual([{ path: 'a.txt', index: '?', workdir: '?' }]);
    await add(repo, 'a.txt');
    expect(await hasDiff(repo, undefined, { staged: true })).toBe(true);
    expect(await diff(repo, undefined, { staged: true, nameOnly: true })).toEqual(['a.txt']);
    const result = await commit(repo, { message: 'first' });
    expect((await log(repo)).map((c) => c.hash)).toEqual([result.hash]);
    await branchCreate(repo, 'topic');
    expect(await branchCurrent(repo)).toBe('main');
    expect((await branchList(repo)).map((b) => b.name).sort()).toEqual(['main', 'topic']);
  });

  it('agrees with the class methods that delegate to it', async () => {
    expect(await repo.status()).toEqual(await status(repo));
    expect(await repo.branch.list()).toEqual(await branchList(repo));
  });

  it('follows setLfsMode through the shared state', () => {
    repo.setLfsMode('disabled');
    expect(repoStateOf(repo).lfsMode).toBe('disabled');
    repo.setLfsMode('enabled');
    expect(repoStateOf(repo).lfsMode).toBe('enabled');
  });

  it('refuses a value that only looks like a repository', async () => {
    const fake = { kind: 'worktree', workdir: repo.workdir } as const;
    await expect(status(fake)).rejects.toThrow(GitArgumentError);
    expect(() => repoStateOf(fake)).toThrow(/opened by type-git/);
  });
});
