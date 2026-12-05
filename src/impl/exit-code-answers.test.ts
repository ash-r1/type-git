/**
 * Typed APIs for Git commands whose exit code is the answer (#198).
 */

import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { Git } from '../core/git.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { createGit } from './git-impl.js';

describe('exit-code answers', () => {
  let tempDir: string;
  let repoPath: string;
  let git: Git;

  beforeAll(async () => {
    git = await createGit({
      adapters: createNodeAdapters(),
      useLegacyVersion: process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true',
    });
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-exit-answer-'));
    repoPath = join(tempDir, 'repo');
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function initRepo(): Promise<WorktreeRepo> {
    const repo = (await git.init(repoPath)) as WorktreeRepo;
    await repo.raw(['config', 'user.email', 'test@example.com']);
    await repo.raw(['config', 'user.name', 'Test User']);
    await writeFile(join(repoPath, 'file.txt'), 'one\n');
    await repo.raw(['add', 'file.txt'], { throwOnNonZero: true });
    await repo.raw(['commit', '-m', 'first'], { throwOnNonZero: true });
    return repo;
  }

  async function exitCodeOf(promise: Promise<unknown>): Promise<number | undefined> {
    const error = await promise.then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return (error as GitError).context.exitCode;
  }

  function aborted(): AbortSignal {
    const controller = new AbortController();
    controller.abort();
    return controller.signal;
  }

  describe('isAncestor', () => {
    it('answers true for an ancestor and for the commit itself, false otherwise', async () => {
      const repo = await initRepo();
      const first = (await repo.raw(['rev-parse', 'HEAD'])).stdout.trim();
      await repo.raw(['commit', '--allow-empty', '-m', 'second'], { throwOnNonZero: true });

      await expect(repo.isAncestor(first, 'HEAD')).resolves.toBe(true);
      await expect(repo.isAncestor('HEAD', 'HEAD')).resolves.toBe(true);
      await expect(repo.isAncestor('HEAD', first)).resolves.toBe(false);
    });

    it('throws for an unknown revision or a non-commit (exit 128)', async () => {
      const repo = await initRepo();
      await expect(exitCodeOf(repo.isAncestor('HEAD', 'missing'))).resolves.toBe(128);
      await expect(exitCodeOf(repo.isAncestor('HEAD^{tree}', 'HEAD'))).resolves.toBe(128);
    });

    it('refuses option-like and empty revisions before Git runs', async () => {
      const repo = await initRepo();
      await expect(repo.isAncestor('--all', 'HEAD')).rejects.toThrow(GitArgumentError);
      await expect(repo.isAncestor('HEAD', '')).rejects.toThrow(GitArgumentError);
    });

    it('throws when aborted', async () => {
      const repo = await initRepo();
      await expect(repo.isAncestor('HEAD', 'HEAD', { signal: aborted() })).rejects.toThrow(
        GitError,
      );
    });
  });

  describe('refExists', () => {
    it('answers for full ref names and HEAD', async () => {
      const repo = await initRepo();
      const branch = (await repo.raw(['symbolic-ref', 'HEAD'])).stdout.trim();

      await expect(repo.refExists(branch)).resolves.toBe(true);
      await expect(repo.refExists('HEAD')).resolves.toBe(true);
      await expect(repo.refExists('refs/heads/missing')).resolves.toBe(false);
      // Short names are not expanded by --verify.
      await expect(repo.refExists(branch.replace('refs/heads/', ''))).resolves.toBe(false);
    });

    it('answers false for a symbolic ref whose target is missing', async () => {
      const repo = await initRepo();
      await repo.raw(['symbolic-ref', 'refs/heads/link', 'refs/heads/missing'], {
        throwOnNonZero: true,
      });
      await expect(repo.refExists('refs/heads/link')).resolves.toBe(false);
    });

    it('refuses option-like and empty refs before Git runs', async () => {
      const repo = await initRepo();
      await expect(repo.refExists('--head')).rejects.toThrow(GitArgumentError);
      await expect(repo.refExists('')).rejects.toThrow(GitArgumentError);
    });

    it('throws when aborted', async () => {
      const repo = await initRepo();
      await expect(repo.refExists('HEAD', { signal: aborted() })).rejects.toThrow(GitError);
    });
  });

  describe('checkIgnore', () => {
    it('returns the ignored paths in input order, including unusual names', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, '.gitignore'), '*.log\n-*\n');

      await expect(
        repo.checkIgnore(['b.log', 'keep.txt', 'a b.log', 'line\nbreak.log', '-dash']),
      ).resolves.toEqual(['b.log', 'a b.log', 'line\nbreak.log', '-dash']);
    });

    it('matches a leading colon literally instead of as pathspec magic', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, '.gitignore'), '*.log\n');

      await expect(
        repo.checkIgnore([':a.log', ':(exclude)b.log', './:c.log', 'keep.txt', ':d.log']),
      ).resolves.toEqual([':a.log', ':(exclude)b.log', './:c.log', ':d.log']);
    });

    it('returns an empty array when nothing is ignored or no path is given', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, '.gitignore'), '*.log\n');

      await expect(repo.checkIgnore(['keep.txt'])).resolves.toEqual([]);
      await expect(repo.checkIgnore([])).resolves.toEqual([]);
    });

    it('reports tracked files only with noIndex', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, '.gitignore'), '*.txt\n');

      await expect(repo.checkIgnore(['file.txt'])).resolves.toEqual([]);
      await expect(repo.checkIgnore(['file.txt'], { noIndex: true })).resolves.toEqual([
        'file.txt',
      ]);
    });

    it('throws for a path outside the repository or an empty path (exit 128)', async () => {
      const repo = await initRepo();
      await expect(exitCodeOf(repo.checkIgnore(['../outside.log']))).resolves.toBe(128);
      await expect(exitCodeOf(repo.checkIgnore(['']))).resolves.toBe(128);
    });

    it('refuses a path containing NUL before Git runs', async () => {
      const repo = await initRepo();
      await expect(repo.checkIgnore(['a\0b'])).rejects.toThrow(GitArgumentError);
      await expect(repo.checkIgnore('a.log' as unknown as string[])).rejects.toThrow(
        GitArgumentError,
      );
    });

    it('leaves out paths that a negated pattern re-includes, on every Git version', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, '.gitignore'), '*.log\n!keep.log\n\\!bang\n');

      await expect(repo.checkIgnore(['a.log', 'keep.log', '!bang'])).resolves.toEqual([
        'a.log',
        '!bang',
      ]);
      await expect(repo.checkIgnore(['keep.log'])).resolves.toEqual([]);
    });

    it('keeps the paths it was called with when the caller changes its array', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, '.gitignore'), '*.log\n');
      const paths = ['a.log', 'keep.txt'];

      const pending = repo.checkIgnore(paths);
      paths.length = 0;
      await expect(pending).resolves.toEqual(['a.log']);
    });

    it('throws for an empty path list when already aborted', async () => {
      const repo = await initRepo();
      await expect(repo.checkIgnore([], { signal: aborted() })).rejects.toThrow(GitError);
    });

    it('answers each duplicate and directory path in input order', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, '.gitignore'), '*.log\nbuild/\n');

      await expect(
        repo.checkIgnore(['a.log', 'keep.txt', 'a.log', 'build/', 'build/out.js', 'ü.log']),
      ).resolves.toEqual(['a.log', 'a.log', 'build/', 'build/out.js', 'ü.log']);
    });

    it('throws when aborted', async () => {
      const repo = await initRepo();
      await expect(repo.checkIgnore(['x.log'], { signal: aborted() })).rejects.toThrow(GitError);
    });
  });

  describe('hasDiff', () => {
    it('answers for the working tree, the index and a target', async () => {
      const repo = await initRepo();
      await expect(repo.hasDiff()).resolves.toBe(false);

      await writeFile(join(repoPath, 'file.txt'), 'two\n');
      await expect(repo.hasDiff()).resolves.toBe(true);
      await expect(repo.hasDiff(undefined, { staged: true })).resolves.toBe(false);
      await expect(repo.hasDiff('HEAD')).resolves.toBe(true);

      await repo.raw(['add', 'file.txt'], { throwOnNonZero: true });
      await expect(repo.hasDiff()).resolves.toBe(false);
      await expect(repo.hasDiff(undefined, { staged: true })).resolves.toBe(true);
    });

    it('ignores untracked files and honors paths and ignoreWhitespace', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, 'untracked.txt'), 'new\n');
      await expect(repo.hasDiff()).resolves.toBe(false);

      await writeFile(join(repoPath, 'file.txt'), 'one \n');
      await expect(repo.hasDiff()).resolves.toBe(true);
      await expect(repo.hasDiff(undefined, { ignoreWhitespace: true })).resolves.toBe(false);
      await expect(repo.hasDiff(undefined, { paths: ['untracked.txt'] })).resolves.toBe(false);
      await expect(repo.hasDiff(undefined, { paths: ['file.txt'] })).resolves.toBe(true);
    });

    it('throws for an unknown revision (exit 128)', async () => {
      const repo = await initRepo();
      await expect(exitCodeOf(repo.hasDiff('missing'))).resolves.toBe(128);
    });

    it('never reads the target as a path', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, 'file.txt'), 'two\n');
      await expect(exitCodeOf(repo.hasDiff('file.txt'))).resolves.toBe(128);
    });

    it('combines a target with paths, and sees mode-only changes', async () => {
      const repo = await initRepo();
      await writeFile(join(repoPath, 'other.txt'), 'x\n');
      await repo.raw(['add', 'other.txt'], { throwOnNonZero: true });
      await repo.raw(['commit', '-m', 'second'], { throwOnNonZero: true });
      await expect(repo.hasDiff('HEAD~1', { paths: ['file.txt'] })).resolves.toBe(false);
      await expect(repo.hasDiff('HEAD~1', { paths: ['other.txt'] })).resolves.toBe(true);
      await expect(repo.hasDiff('HEAD~1..HEAD')).resolves.toBe(true);

      if (process.platform !== 'win32') {
        await chmod(join(repoPath, 'file.txt'), 0o755);
        await expect(repo.hasDiff()).resolves.toBe(true);
      }
    });

    it('counts a pure rename as a difference, also with ignoreWhitespace', async () => {
      const repo = await initRepo();
      await repo.raw(['mv', 'file.txt', 'renamed.txt'], { throwOnNonZero: true });

      await expect(repo.hasDiff(undefined, { staged: true })).resolves.toBe(true);
      await expect(repo.hasDiff(undefined, { staged: true, ignoreWhitespace: true })).resolves.toBe(
        true,
      );
    });

    it('refuses paths with NUL or that are not an array before Git runs', async () => {
      const repo = await initRepo();
      await expect(repo.hasDiff(undefined, { paths: ['a\0b'] })).rejects.toThrow(GitArgumentError);
      await expect(
        repo.hasDiff(undefined, { paths: 'file.txt' as unknown as string[] }),
      ).rejects.toThrow(GitArgumentError);
    });

    it('refuses an option-like target before Git runs', async () => {
      const repo = await initRepo();
      await expect(repo.hasDiff('--output=x' as string)).rejects.toThrow(GitArgumentError);
    });

    it('throws when aborted', async () => {
      const repo = await initRepo();
      await expect(repo.hasDiff(undefined, { signal: aborted() })).rejects.toThrow(GitError);
    });
  });
});
