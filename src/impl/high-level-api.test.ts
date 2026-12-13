/**
 * Tests for High-level API implementations
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { Git } from '../core/git.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { CliRunner } from '../runner/cli-runner.js';
import { createGit } from './git-impl.js';

/**
 * Whether to use legacy Git version mode.
 * Set TYPE_GIT_USE_LEGACY_VERSION=true for testing with Git 2.25.x
 */
const USE_LEGACY_VERSION = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';

// Regex patterns for test assertions
const SHA40_REGEX = /^[a-f0-9]{40}$/;
const HEX_STRING_REGEX = /^[a-f0-9]+$/;

describe('High-level API', () => {
  let tempDir: string;
  let git: Git;

  beforeAll(async () => {
    git = await createGit({
      adapters: createNodeAdapters(),
      useLegacyVersion: USE_LEGACY_VERSION,
    });
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-highlevel-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function initRepoWithCommit(path: string): Promise<WorktreeRepo> {
    const repo = await git.init(path);
    if ('workdir' in repo) {
      await repo.raw(['config', 'user.email', 'test@example.com']);
      await repo.raw(['config', 'user.name', 'Test User']);
      await writeFile(join(path, 'README.md'), '# Test');
      await repo.add('README.md');
      await repo.commit({ message: 'Initial commit' });
      return repo;
    }
    throw new Error('Expected worktree repo');
  }

  describe('add', () => {
    it('should add a single file', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await git.init(repoPath);

      if ('workdir' in repo) {
        await writeFile(join(repoPath, 'test.txt'), 'hello');
        await repo.add('test.txt');

        const status = await repo.status();
        expect(status.entries.some((e) => e.path === 'test.txt' && e.index === 'A')).toBe(true);
      }
    });

    it('should add multiple files', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await git.init(repoPath);

      if ('workdir' in repo) {
        await writeFile(join(repoPath, 'file1.txt'), 'hello1');
        await writeFile(join(repoPath, 'file2.txt'), 'hello2');
        await repo.add(['file1.txt', 'file2.txt']);

        const status = await repo.status();
        expect(status.entries.some((e) => e.path === 'file1.txt' && e.index === 'A')).toBe(true);
        expect(status.entries.some((e) => e.path === 'file2.txt' && e.index === 'A')).toBe(true);
      }
    });

    it('should add all files with --all', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await git.init(repoPath);

      if ('workdir' in repo) {
        await writeFile(join(repoPath, 'file1.txt'), 'hello1');
        await writeFile(join(repoPath, 'file2.txt'), 'hello2');
        await repo.add('.', { all: true });

        const status = await repo.status();
        expect(status.entries.filter((e) => e.index === 'A').length).toBe(2);
      }
    });
  });

  describe('branch', () => {
    it('should list branches', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const branches = await repo.branch.list();
      expect(branches.length).toBeGreaterThan(0);
      expect(branches.some((b) => b.current)).toBe(true);
    });

    it('should get current branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await git.init(repoPath, { initialBranch: 'main' });

      if ('workdir' in repo) {
        await repo.raw(['config', 'user.email', 'test@example.com']);
        await repo.raw(['config', 'user.name', 'Test User']);
        await writeFile(join(repoPath, 'README.md'), '# Test');
        await repo.add('README.md');
        await repo.commit({ message: 'Initial commit' });

        const current = await repo.branch.current();
        expect(current).toBe('main');
      }
    });

    it('should create a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.branch.create('feature');
      const branches = await repo.branch.list();
      expect(branches.some((b) => b.name === 'feature')).toBe(true);
    });

    it('creates a branch and then sets its upstream', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      const base = await repo.branch.current();
      if (!base) {
        throw new Error('expected a current branch');
      }

      // Git treats --set-upstream-to as its own action; one command would not create it.
      await repo.branch.create('feature', { setUpstreamTo: base, startPoint: 'HEAD' });
      const branches = await repo.branch.list();
      expect(branches.some((b) => b.name === 'feature')).toBe(true);
      const upstream = await repo.raw(['rev-parse', '--abbrev-ref', 'feature@{upstream}']);
      expect(upstream.stdout.trim()).toBe(base);
    });

    it('refuses setUpstreamTo with recurseSubmodules before running Git', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await expect(
        repo.branch.create('feature', { setUpstreamTo: 'main', recurseSubmodules: true }),
      ).rejects.toThrow(GitArgumentError);
      const branches = await repo.branch.list();
      expect(branches.some((b) => b.name === 'feature')).toBe(false);
    });

    it('refuses new branch names that check_refname_format rejects before running Git', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      for (const name of ['a..b', 'HEAD', 'x.lock', 'a b', 'a@{b']) {
        await expect(repo.branch.create(name)).rejects.toThrow(GitArgumentError);
      }
      await repo.branch.create('topic');
      await expect(repo.branch.rename('topic', 'bad/')).rejects.toThrow(GitArgumentError);
      // Only the exact name HEAD is reserved.
      await repo.branch.create('x/HEAD');
      const branches = await repo.branch.list();
      expect(branches.map((b) => b.name).sort()).toContain('x/HEAD');
      expect(branches.some((b) => b.name === 'topic')).toBe(true);
    });

    it('refuses sort keys that ref_sorting_options rejects before running Git', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      for (const sort of ['', 'bogus', '-', 'objectname:short=0', 'color:bogus', 'align']) {
        await expect(repo.branch.list({ sort })).rejects.toThrow(GitArgumentError);
      }
      const branches = await repo.branch.list({ sort: '-v:committerdate' });
      expect(branches.length).toBeGreaterThan(0);
    });

    it('should delete a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.branch.create('to-delete');
      await repo.branch.delete('to-delete');

      const branches = await repo.branch.list();
      expect(branches.some((b) => b.name === 'to-delete')).toBe(false);
    });

    it('should rename a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.branch.create('old-name');
      await repo.branch.rename('old-name', 'new-name');

      const branches = await repo.branch.list();
      expect(branches.some((b) => b.name === 'old-name')).toBe(false);
      expect(branches.some((b) => b.name === 'new-name')).toBe(true);
    });

    it('returns the tip subject with verbose, and only then', async () => {
      const repo = await initRepoWithCommit(join(tempDir, 'repo'));

      const plain = await repo.branch.list();
      expect(plain[0]).not.toHaveProperty('subject');
      const verbose = await repo.branch.list({ verbose: true });
      expect(verbose.map((b) => b.subject)).toEqual(['Initial commit']);
      expect(verbose[0]?.commit).toBe(plain[0]?.commit);
    });

    it('abbreviates the commit as --abbrev does for -v', async () => {
      const repo = await initRepoWithCommit(join(tempDir, 'repo'));
      const full = (await repo.revParse('HEAD')).trim();

      // git branch -v --abbrev=<n>: 0 is the full name, below 4 is 4, past the length is full.
      for (const [abbrev, length] of [
        [0, full.length],
        [1, 4],
        [-1, 4],
        [12, 12],
        [full.length + 10, full.length],
      ] as const) {
        const [branch] = await repo.branch.list({ abbrev });
        expect(branch?.commit).toBe(full.slice(0, length));
      }
      for (const abbrev of [1.5, 2 ** 31, -(2 ** 31) - 1, Number.NaN]) {
        await expect(repo.branch.list({ abbrev })).rejects.toThrow(GitArgumentError);
      }
    });

    it('keeps trailing whitespace in the verbose subject', async () => {
      const repo = await initRepoWithCommit(join(tempDir, 'repo'));
      await repo.raw(['commit', '--allow-empty', '--cleanup=verbatim', '-m', ' lead  trail \t']);
      const [branch] = await repo.branch.list({ verbose: true });
      expect(branch?.subject).toBe(' lead  trail \t');
    });

    it('reports the verbose subject exactly as Git prints it, a trailing CR included', async () => {
      const repo = await initRepoWithCommit(join(tempDir, 'repo'));
      await repo.raw(['commit', '--allow-empty', '--cleanup=verbatim', '-m', 'tail\r']);
      const printed = await repo.raw([
        'for-each-ref',
        '--format=%(contents:subject)%00',
        'refs/heads/',
      ]);
      const [branch] = await repo.branch.list({ verbose: true });
      // Git 2.25 keeps the CR at the end of the subject; later versions drop it.
      expect(branch?.subject).toBe(printed.stdout.split('\0')[0]);
    });
  });

  describe('checkout', () => {
    it('should checkout a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.branch.create('feature');
      await repo.checkout('feature');

      const current = await repo.branch.current();
      expect(current).toBe('feature');
    });

    it('should create and checkout a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.checkout('new-feature', { createBranch: true });

      const current = await repo.branch.current();
      expect(current).toBe('new-feature');
    });

    it('should checkout specific files from index (pathspec mode)', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      // Modify the file that was created by initRepoWithCommit
      const filePath = join(repoPath, 'README.md');
      await writeFile(filePath, 'modified content');

      // Verify modification
      const beforeCheckout = await readFile(filePath, 'utf8');
      expect(beforeCheckout).toBe('modified content');

      // Checkout from index (discard working tree changes)
      await repo.checkout(['README.md']);

      // File should be restored to index state (original content)
      const afterCheckout = await readFile(filePath, 'utf8');
      expect(afterCheckout).toBe('# Test');
    });

    it('should checkout specific files from a commit (pathspec mode with source)', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      // Create second commit with modified file
      const filePath = join(repoPath, 'README.md');
      await writeFile(filePath, 'second version');
      await repo.add('README.md');
      await repo.commit({ message: 'Second commit' });

      // Modify file again (not committed)
      await writeFile(filePath, 'third version');

      // Checkout from HEAD (the committed version)
      await repo.checkout(['README.md'], { source: 'HEAD' });

      // File should be restored to HEAD state
      const afterCheckout = await readFile(filePath, 'utf8');
      expect(afterCheckout).toBe('second version');
    });

    it('should checkout files from specific commit hash', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      const filePath = join(repoPath, 'README.md');

      // Get the first commit hash
      const logs = await repo.log({ maxCount: 1 });
      const firstCommitHash = logs[0].hash;

      // Create second commit
      await writeFile(filePath, 'second version');
      await repo.add('README.md');
      await repo.commit({ message: 'Second commit' });

      // Checkout from first commit using hash
      await repo.checkout(['README.md'], { source: firstCommitHash });

      const afterCheckout = await readFile(filePath, 'utf8');
      expect(afterCheckout).toBe('# Test');
    });
  });

  describe('commit', () => {
    it('refuses authors and dates that Git refuses before running Git', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      const head = (await repo.raw(['rev-parse', 'HEAD'])).stdout;
      const run = vi.spyOn(CliRunner.prototype, 'run');
      try {
        for (const opts of [
          { author: 'x>' },
          { author: ' <a@example.test>' },
          { date: 'friday' },
          { date: 'never' },
          { date: new Date(Number.NaN) },
        ]) {
          await expect(
            repo.commit({ message: 'refused', allowEmpty: true, ...opts }),
          ).rejects.toThrow(GitArgumentError);
        }
        // Refused before any Git process starts.
        expect(run).not.toHaveBeenCalled();
        await repo.raw(['rev-parse', 'HEAD']);
        expect(run).toHaveBeenCalled();
      } finally {
        run.mockRestore();
      }
      expect((await repo.raw(['rev-parse', 'HEAD'])).stdout).toBe(head);
      await repo.commit({
        message: 'dated',
        allowEmpty: true,
        author: 'A U Thor <author@example.test>',
        date: new Date(1_700_000_000_000),
      });
      const log = await repo.raw(['log', '-1', '--format=%an|%ae|%at']);
      expect(log.stdout.trim()).toBe('A U Thor|author@example.test|1700000000');
    });

    it('should create a commit', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await git.init(repoPath);

      if ('workdir' in repo) {
        await repo.raw(['config', 'user.email', 'test@example.com']);
        await repo.raw(['config', 'user.name', 'Test User']);
        await writeFile(join(repoPath, 'test.txt'), 'hello');
        await repo.add('test.txt');

        const result = await repo.commit({ message: 'Add test file' });

        expect(result.hash).toBeTruthy();
        expect(result.summary).toBe('Add test file');
      }
    });

    it('should create empty commit with allowEmpty', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const result = await repo.commit({
        message: 'Empty commit',
        allowEmpty: true,
      });

      expect(result.hash).toBeTruthy();
      expect(result.summary).toBe('Empty commit');
    });
  });

  describe('diff', () => {
    it('should show diff of working tree changes', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'README.md'), '# Updated Test');

      const result = await repo.diff();
      expect(result.raw).toContain('Updated');
    });

    it('should show staged diff', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'README.md'), '# Staged Test');
      await repo.add('README.md');

      const result = await repo.diff(undefined, { staged: true });
      expect(result.raw).toContain('Staged');
    });

    it('should show name-status diff', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'README.md'), '# Modified');
      await repo.add('README.md');

      const result = await repo.diff(undefined, { staged: true, nameStatus: true });
      expect(result.files.length).toBeGreaterThan(0);
      expect(result.files.some((f) => f.path === 'README.md')).toBe(true);
    });
  });

  describe('reset', () => {
    it('should reset staged files', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'new.txt'), 'new file');
      await repo.add('new.txt');

      let status = await repo.status();
      expect(status.entries.some((e) => e.path === 'new.txt' && e.index === 'A')).toBe(true);

      await repo.reset();

      status = await repo.status();
      expect(status.entries.some((e) => e.path === 'new.txt' && e.index === '?')).toBe(true);
    });

    it('takes the target as a revision even when a path has the same name', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await repo.raw(['branch', 'topic']);
      await writeFile(join(repoPath, 'topic'), 'a file named like the branch');
      await repo.add('topic');
      await repo.raw(['commit', '-m', 'add topic']);

      await repo.reset('topic', { mode: 'hard' });

      const head = await repo.raw(['rev-parse', 'HEAD', 'topic']);
      const [current, topic] = head.stdout.trim().split('\n');
      expect(current).toBe(topic);
    });
  });

  describe('rm', () => {
    it('should remove a file from index', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.rm('README.md', { cached: true });

      const status = await repo.status();
      expect(status.entries.some((e) => e.path === 'README.md' && e.index === 'D')).toBe(true);
    });
  });

  describe('stash', () => {
    it('should stash changes', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      // Modify tracked file
      await writeFile(join(repoPath, 'README.md'), '# Stashed changes');

      // Stash with includeUntracked for better coverage
      await repo.stash.push({ message: 'WIP', includeUntracked: true });

      const status = await repo.status();
      expect(status.entries.length).toBe(0);

      const stashes = await repo.stash.list();
      expect(stashes.length).toBeGreaterThanOrEqual(1);
    });

    it('should pop stashed changes', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'README.md'), '# Stashed changes');
      await repo.stash.push();
      await repo.stash.pop();

      const status = await repo.status();
      expect(status.entries.some((e) => e.path === 'README.md')).toBe(true);
    });

    it('selects stash entries by number and refuses indexes Git would not read as one', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await writeFile(join(repoPath, 'README.md'), 'first');
      await repo.stash.push({ message: 'first' });
      await writeFile(join(repoPath, 'README.md'), 'second');
      await repo.stash.push({ message: 'second' });

      // Git reads a fraction as a reflog date, which selects an entry instead of failing.
      const byDate = await repo.raw(['rev-parse', '--verify', '-q', 'stash@{1.5}']);
      expect(byDate.exitCode).toBe(0);
      // Nine or more digits are a timestamp, not an entry number.
      const byTime = await repo.raw(['rev-parse', '--verify', '-q', 'stash@{100000000}']);
      expect(byTime.exitCode).toBe(0);

      for (const index of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 100_000_000]) {
        await expect(repo.stash.apply({ index })).rejects.toThrow(GitArgumentError);
        await expect(repo.stash.pop({ index })).rejects.toThrow(GitArgumentError);
        await expect(repo.stash.drop(index)).rejects.toThrow(GitArgumentError);
      }
      expect((await repo.stash.list()).map((entry) => entry.message)).toEqual(['second', 'first']);

      // The largest entry number is passed to Git, which reports the missing entry itself.
      const largest = await repo.stash
        .apply({ index: 99_999_999 })
        .catch((error: unknown) => error);
      expect(largest).toBeInstanceOf(GitError);
      expect(largest).not.toBeInstanceOf(GitArgumentError);

      await repo.stash.drop(1);
      expect((await repo.stash.list()).map((entry) => entry.message)).toEqual(['second']);
    });

    it('refuses an empty path, which Git rejects as a pathspec', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await writeFile(join(repoPath, 'README.md'), 'changed');

      const native = await repo.raw(['stash', 'push', '--', '']);
      expect(native.exitCode).not.toBe(0);
      await expect(repo.stash.push({ paths: ['README.md', ''] })).rejects.toThrow(GitArgumentError);
      expect(await repo.stash.list()).toEqual([]);

      await repo.stash.push({ paths: ['README.md'] });
      expect(await repo.stash.list()).toHaveLength(1);
    });
  });

  describe('switch', () => {
    it('should switch branches', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.branch.create('feature');
      await repo.switch('feature');

      const current = await repo.branch.current();
      expect(current).toBe('feature');
    });

    it('should create and switch to a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.switch('new-feature', { create: true });

      const current = await repo.branch.current();
      expect(current).toBe('new-feature');
    });
  });

  describe('tag', () => {
    it('should list tags', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.tag.create('v1.0.0');
      const tags = await repo.tag.list();

      expect(tags).toContain('v1.0.0');
    });

    it('should create annotated tag', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.tag.create('v1.0.0', { message: 'Release 1.0.0' });
      const info = await repo.tag.show('v1.0.0');

      expect(info.annotated).toBe(true);
      expect(info.message).toBe('Release 1.0.0');
    });

    it('should delete a tag', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.tag.create('to-delete');
      await repo.tag.delete('to-delete');

      const tags = await repo.tag.list();
      expect(tags).not.toContain('to-delete');
    });
  });

  describe('merge', () => {
    it('should merge branches', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      // Get the current branch name (might be master or main)
      const mainBranch = await repo.branch.current();
      expect(mainBranch).not.toBeNull();
      if (!mainBranch) {
        throw new Error('Expected main branch to be set');
      }

      // Create feature branch and add a commit
      await repo.switch('feature', { create: true });
      await writeFile(join(repoPath, 'feature.txt'), 'feature content');
      await repo.add('feature.txt');
      await repo.commit({ message: 'Add feature' });

      // Switch back to original branch and merge
      await repo.switch(mainBranch);
      const result = await repo.merge('feature');

      expect(result.success).toBe(true);
      expect(result.fastForward).toBe(true);
    });
  });

  describe('show', () => {
    it('should show commit details', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const output = await repo.show('HEAD');
      expect(output).toContain('Initial commit');
    });
  });

  describe('clean', () => {
    it('should clean untracked files with dry-run', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'untracked.txt'), 'untracked');
      const cleaned = await repo.clean({ force: true, dryRun: true });

      expect(cleaned).toContain('untracked.txt');
    });
  });

  describe('mv', () => {
    it('should move a file', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await repo.mv('README.md', 'DOCS.md');

      const status = await repo.status();
      expect(status.entries.some((e) => e.path === 'DOCS.md')).toBe(true);
    });
  });

  describe('restore', () => {
    it('should restore staged file', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'new.txt'), 'new content');
      await repo.add('new.txt');

      await repo.restore('new.txt', { staged: true });

      const status = await repo.status();
      expect(status.entries.some((e) => e.path === 'new.txt' && e.index === '?')).toBe(true);
    });
  });

  describe('revParse', () => {
    it('should resolve HEAD to SHA', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const sha = await repo.revParse('HEAD');
      expect(sha).toMatch(SHA40_REGEX);
    });

    it('should return undefined for a missing commit with verify and quiet', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      const missing = '1234567890123456789012345678901234567890';

      await expect(
        repo.revParse(`${missing}^{commit}`, { verify: true, quiet: true }),
      ).resolves.toBeUndefined();
      await expect(repo.revParse(`${missing}^{commit}`, { verify: true })).rejects.toThrow();

      const head = await repo.revParse('HEAD');
      await expect(repo.revParse('HEAD^{commit}', { verify: true, quiet: true })).resolves.toBe(
        head,
      );
    });

    it('should reject quiet without verify', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await expect(repo.revParse('HEAD', { quiet: true } as never)).rejects.toThrow(
        'revParse: quiet requires verify',
      );
    });

    it('should resolve HEAD with short option', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const shortSha = await repo.revParse('HEAD', { short: true });
      expect(shortSha.length).toBeLessThan(40);
      expect(shortSha).toMatch(HEX_STRING_REGEX);
    });

    it('should resolve HEAD with specific short length', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const shortSha = await repo.revParse('HEAD', { short: 8 });
      expect(shortSha.length).toBeLessThanOrEqual(8);
    });

    it('should get branch name with abbrevRef', async () => {
      const repoPath = join(tempDir, 'repo');
      await git.init(repoPath, { initialBranch: 'main' });
      const repo = await git.open(repoPath);

      if ('workdir' in repo) {
        await repo.raw(['config', 'user.email', 'test@example.com']);
        await repo.raw(['config', 'user.name', 'Test User']);
        await writeFile(join(repoPath, 'README.md'), '# Test');
        await repo.add('README.md');
        await repo.commit({ message: 'Initial commit' });

        const branchName = await repo.revParse('HEAD', { abbrevRef: true });
        expect(branchName).toBe('main');
      }
    });

    it('should get git directory path', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const gitDir = await repo.revParse({ gitDir: true });
      expect(gitDir).toContain('.git');
    });

    it('should get repository toplevel', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const toplevel = await repo.revParse({ showToplevel: true });
      expect(toplevel).toContain('repo');
    });

    it('should check if inside work tree', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const isWorkTree = await repo.revParse({ isInsideWorkTree: true });
      expect(isWorkTree).toBe(true);
    });

    it('should check if bare repository', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const isBare = await repo.revParse({ isBareRepository: true });
      expect(isBare).toBe(false);
    });

    it('should check if shallow repository', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const isShallow = await repo.revParse({ isShallowRepository: true });
      expect(isShallow).toBe(false);
    });

    it('should list all branches', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      // Create another branch
      await repo.branch.create('feature');

      const branches = await repo.revParse({ branches: true });
      expect(branches).toBeInstanceOf(Array);
      expect(branches.length).toBeGreaterThanOrEqual(1);
    });

    it('should get symbolic full name', async () => {
      const repoPath = join(tempDir, 'repo');
      await git.init(repoPath, { initialBranch: 'main' });
      const repo = await git.open(repoPath);

      if ('workdir' in repo) {
        await repo.raw(['config', 'user.email', 'test@example.com']);
        await repo.raw(['config', 'user.name', 'Test User']);
        await writeFile(join(repoPath, 'README.md'), '# Test');
        await repo.add('README.md');
        await repo.commit({ message: 'Initial commit' });

        const fullName = await repo.revParse('HEAD', { symbolicFullName: true });
        expect(fullName).toBe('refs/heads/main');
      }
    });

    it('should verify a valid ref', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const sha = await repo.revParse('HEAD', { verify: true });
      expect(sha).toMatch(SHA40_REGEX);
    });

    it('should get object format', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const format = await repo.revParse({ showObjectFormat: true });
      expect(format).toBe('sha1');
    });
  });
});
