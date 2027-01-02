/**
 * branchCopy (`git branch -c|-C`) and branchUnsetUpstream (`git branch --unset-upstream`) against
 * real Git: a work tree, a detached HEAD, a bare repository, missing branches and names Git would
 * read as options.
 */
import { mkdtemp, rm as removeDirectory, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import {
  branchCopy,
  branchCreate,
  branchList,
  branchSetUpstream,
  branchUnsetUpstream,
} from './branch.js';

let tempDir: string;
let repo: WorktreeRepo;
let ctx: ReturnType<typeof createContext>;

const config = async (key: string): Promise<string | null> => {
  const result = await tg.raw(repo, ['config', '--get', key]);
  return result.exitCode === 0 ? result.stdout.trim() : null;
};
const names = async (): Promise<string[]> =>
  (await branchList(repo)).map((branch) => branch.name).sort();
const head = async (): Promise<string> =>
  (await tg.raw(repo, ['rev-parse', '--symbolic-full-name', 'HEAD'])).stdout.trim();

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'type-git-branch-copy-'));
  const env = { GIT_CONFIG_GLOBAL: join(tempDir, 'global'), GIT_CONFIG_NOSYSTEM: '1' };
  await writeFile(env.GIT_CONFIG_GLOBAL, '');
  ctx = createContext({ env });
  repo = await initRepo(ctx, join(tempDir, 'repo'), { initialBranch: 'main' });
  await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
  await tg.raw(repo, ['config', 'user.name', 'Test User']);
  await tg.commit(repo, { message: 'seed', allowEmpty: true });
  await branchCreate(repo, 'topic');
  await branchSetUpstream(repo, 'topic', 'main');
});

afterEach(async () => {
  await removeDirectory(tempDir, { recursive: true, force: true });
});

describe('branchUnsetUpstream', () => {
  it('removes the upstream of the named branch', async () => {
    expect(await config('branch.topic.merge')).toBe('refs/heads/main');
    await branchUnsetUpstream(repo, 'topic');
    expect(await config('branch.topic.merge')).toBeNull();
    expect(await config('branch.topic.remote')).toBeNull();
  });

  it('leaves Git to fail for a branch without an upstream or a missing branch', async () => {
    await expect(branchUnsetUpstream(repo, 'main')).rejects.toThrow(/no upstream information/i);
    await expect(branchUnsetUpstream(repo, 'missing')).rejects.toBeInstanceOf(GitError);
  });

  it('reads HEAD as the current branch and fails on a detached HEAD', async () => {
    await tg.raw(repo, ['checkout', '--quiet', 'topic']);
    await branchUnsetUpstream(repo, 'HEAD');
    expect(await config('branch.topic.merge')).toBeNull();
    await tg.raw(repo, ['checkout', '--quiet', '--detach']);
    await expect(branchUnsetUpstream(repo, 'HEAD')).rejects.toThrow(
      /does not point to any branch/i,
    );
  });

  it('refuses an empty name, which Git reads as the current branch, before running Git', async () => {
    await branchSetUpstream(repo, 'main', 'topic');
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    await expect(branchUnsetUpstream(repo, '')).rejects.toBeInstanceOf(GitArgumentError);
    await expect(branchUnsetUpstream(repo, '-d')).rejects.toBeInstanceOf(GitArgumentError);
    expect(await config('branch.main.merge')).toBe('refs/heads/topic');
  });

  it('works in a bare repository', async () => {
    const bare = await tg.clone(ctx, repo.workdir, join(tempDir, 'bare.git'), { bare: true });
    await tg.raw(bare, ['config', 'branch.main.remote', '.']);
    await tg.raw(bare, ['config', 'branch.main.merge', 'refs/heads/main']);
    await branchUnsetUpstream(bare, 'main');
    const left = await tg.raw(bare, ['config', '--get', 'branch.main.merge']);
    expect(left.exitCode).toBe(1);
  });
});

describe('branchCopy', () => {
  it('copies the branch with its upstream and reflog and leaves HEAD alone', async () => {
    await branchCopy(repo, 'topic', 'copy');
    expect(await names()).toEqual(['copy', 'main', 'topic']);
    expect(await config('branch.copy.merge')).toBe('refs/heads/main');
    expect(await config('branch.topic.merge')).toBe('refs/heads/main');
    const reflog = await tg.raw(repo, ['reflog', 'show', '--format=%gs', 'refs/heads/copy']);
    // The copy keeps the reflog of the original (its creation from main).
    expect(reflog.stdout).toMatch(/Created from main/);
    expect(await head()).toBe('refs/heads/main');
  });

  it('copies the current branch without switching to the copy', async () => {
    await branchCopy(repo, 'main', 'main-copy');
    expect(await names()).toEqual(['main', 'main-copy', 'topic']);
    expect(await head()).toBe('refs/heads/main');
  });

  it('refuses an existing name without force and replaces it with force', async () => {
    await branchCreate(repo, 'taken');
    await expect(branchCopy(repo, 'topic', 'taken')).rejects.toThrow(/already exists/);
    await branchCopy(repo, 'topic', 'taken', { force: true });
    expect(await config('branch.taken.merge')).toBe('refs/heads/main');
  });

  it('still refuses to replace a checked-out branch with force', async () => {
    // Older Git says 'Cannot force update the current branch' instead of naming the worktree.
    await expect(branchCopy(repo, 'topic', 'main', { force: true })).rejects.toBeInstanceOf(
      GitError,
    );
    expect(await names()).toEqual(['main', 'topic']);
  });

  it('copies a named branch on a detached HEAD and fails for a missing branch', async () => {
    await tg.raw(repo, ['checkout', '--quiet', '--detach']);
    await branchCopy(repo, 'topic', 'copy');
    expect(await names()).toContain('copy');
    // Older Git reports 'refname refs/heads/missing not found' and 'Branch copy failed'.
    await expect(branchCopy(repo, 'missing', 'other')).rejects.toBeInstanceOf(GitError);
  });

  it('refuses names Git would read as options or refuse as branch names', async () => {
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    await expect(branchCopy(repo, '', 'copy')).rejects.toBeInstanceOf(GitArgumentError);
    await expect(branchCopy(repo, '-f', 'copy')).rejects.toBeInstanceOf(GitArgumentError);
    // @ts-expect-error -- a literal that is never a branch name is a type error
    await expect(branchCopy(repo, 'topic', 'a..b')).rejects.toBeInstanceOf(GitArgumentError);
    // @ts-expect-error -- a literal that is never a branch name is a type error
    await expect(branchCopy(repo, 'topic', '-f')).rejects.toBeInstanceOf(GitArgumentError);
    expect(await names()).toEqual(['main', 'topic']);
  });

  it('works in a bare repository', async () => {
    const bare = await tg.clone(ctx, repo.workdir, join(tempDir, 'bare.git'), { bare: true });
    await branchCopy(bare, 'main', 'copy');
    expect((await branchList(bare)).map((branch) => branch.name).sort()).toEqual([
      'copy',
      'main',
      'topic',
    ]);
  });
});
