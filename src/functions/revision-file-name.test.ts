/**
 * A revision argument whose name is also a file in the work tree. Without a `--` after it, Git
 * reads a name that is not a revision as a path: `log` and `show` filter by the file, `diff`
 * diffs it, and `checkout` restores it from the index. Every function that takes a revision
 * where Git would also take a path ends the revisions with `--`, so the name is a revision or
 * an error.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitError } from '../core/types.js';

let tempDir: string;
let repo: WorktreeRepo;

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'type-git-revision-file-name-'));
  const env = { GIT_CONFIG_GLOBAL: join(tempDir, 'global'), GIT_CONFIG_NOSYSTEM: '1' };
  await writeFile(env.GIT_CONFIG_GLOBAL, '');
  repo = await initRepo(createContext({ env }), join(tempDir, 'repo'), { initialBranch: 'main' });
  await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
  await tg.raw(repo, ['config', 'user.name', 'Test User']);
  await writeFile(join(repo.workdir, 'fileonly'), 'one\n');
  await writeFile(join(repo.workdir, 'both'), 'one\n');
  await writeFile(join(repo.workdir, 'other'), 'one\n');
  await tg.add(repo, ['fileonly', 'both', 'other']);
  await tg.commit(repo, { message: 'first' });
  await tg.branchCreate(repo, 'both');
  await tg.branchCreate(repo, 'refonly');
  await writeFile(join(repo.workdir, 'other'), 'two\n');
  await tg.add(repo, 'other');
  await tg.commit(repo, { message: 'second' });
});

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const subjects = async (ref: string): Promise<string[]> =>
  (await tg.log(repo, { ref })).map((commit) => commit.subject);

describe('a revision named like a file', () => {
  it('log reads ref as a revision', async () => {
    expect(await subjects('refonly')).toEqual(['first']);
    // Both a branch and a file: Git refused it as ambiguous before.
    expect(await subjects('both')).toEqual(['first']);
    // Only a file: Git listed the commits that changed it before.
    await expect(subjects('fileonly')).rejects.toThrow(/bad revision 'fileonly'/);
    await expect(subjects('neither')).rejects.toBeInstanceOf(GitError);
    // Paths still follow the separator.
    const withPaths = await tg.log(repo, { ref: 'main', paths: ['other'] });
    expect(withPaths.map((commit) => commit.subject)).toEqual(['second', 'first']);
  });

  it('diff reads target as a revision', async () => {
    const both = await tg.diff(repo, 'both', { nameStatus: true });
    expect(both.files.map((file) => file.path)).toEqual(['other']);
    // Only a file: Git diffed the work tree file against the index before.
    await expect(tg.diff(repo, 'fileonly', { nameStatus: true })).rejects.toThrow(/bad revision/);
    const range = await tg.diff(repo, 'refonly..main', { nameStatus: true });
    expect(range.files.map((file) => file.path)).toEqual(['other']);
  });

  it('show reads object as a revision', async () => {
    expect(await tg.show(repo, 'both', { format: '%s', quiet: true })).toBe('first\n');
    // Only a file: Git showed HEAD limited to that file before.
    await expect(tg.show(repo, 'fileonly', { format: '%s', quiet: true })).rejects.toThrow(
      /bad revision/,
    );
    expect(await tg.show(repo, 'HEAD:other')).toBe('two\n');
  });

  it('revListCount reads ref as a revision', async () => {
    expect(await tg.revListCount(repo, 'both')).toBe(1);
    // Only a file: Git printed its usage before.
    await expect(tg.revListCount(repo, 'fileonly')).rejects.toThrow(/bad revision/);
  });

  it('revListCount reads HEAD as a revision when a file is named HEAD', async () => {
    await writeFile(join(repo.workdir, 'HEAD'), 'x\n');
    try {
      expect(await tg.revListCount(repo)).toBe(2);
    } finally {
      await rm(join(repo.workdir, 'HEAD'));
    }
  });

  it('revParse reads ref as a revision', async () => {
    const first = (await tg.log(repo, { ref: 'refonly' }))[0]?.hash;
    expect(await tg.revParse(repo, 'both')).toBe(first);
    expect(await tg.revParse(repo, 'both', { abbrevRef: true })).toBe('both');
    // Only a file: Git printed the name back before.
    await expect(tg.revParse(repo, 'fileonly')).rejects.toThrow(/bad revision/);
    expect(await tg.revParse(repo, 'neither', { verify: true, quiet: true })).toBeUndefined();
  });

  it('checkout reads target as a branch or commit, never as a file', async () => {
    await writeFile(join(repo.workdir, 'fileonly'), 'local change\n');
    // Only a file: Git restored it from the index and dropped the change before.
    await expect(tg.checkout(repo, 'fileonly')).rejects.toThrow(/invalid reference/);
    expect(await readFile(join(repo.workdir, 'fileonly'), 'utf8')).toBe('local change\n');
    await tg.checkout(repo, 'both');
    expect(await tg.branchCurrent(repo)).toBe('both');
    await tg.checkout(repo, 'topic', { createBranch: true, startPoint: 'main' });
    expect(await tg.branchCurrent(repo)).toBe('topic');
    await tg.checkout(repo, 'main');
  });

  it('checkout with guess off does not restore a file named like a remote branch', async () => {
    const ctx = createContext({ env: { GIT_CONFIG_GLOBAL: join(tempDir, 'global') } });
    const clone = await tg.clone(ctx, repo.workdir, join(tempDir, 'clone'));
    if (clone.kind !== 'worktree') {
      throw new Error('expected a worktree clone');
    }
    // `refonly` is only a remote-tracking branch in the clone; make it a tracked file too.
    await writeFile(join(clone.workdir, 'refonly'), 'tracked\n');
    await tg.add(clone, 'refonly');
    await tg.raw(clone, ['-c', 'user.name=T', '-c', 'user.email=t@e', 'commit', '-qm', 'file']);
    await writeFile(join(clone.workdir, 'refonly'), 'local change\n');
    await expect(tg.checkout(clone, 'refonly', { guess: false })).rejects.toThrow(
      /invalid reference/,
    );
    expect(await readFile(join(clone.workdir, 'refonly'), 'utf8')).toBe('local change\n');
    await tg.restore(clone, ['refonly']);
    // With guessing, the name is the remote branch: Git creates the local tracking branch.
    await tg.checkout(clone, 'refonly');
    expect(await tg.branchCurrent(clone)).toBe('refonly');
  });
});
