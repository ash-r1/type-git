/**
 * Tests for High-level API implementations
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

// Regex patterns for test assertions
const SHA40_REGEX = /^[a-f0-9]{40}$/;
const HEX_STRING_REGEX = /^[a-f0-9]+$/;

describe('High-level API', () => {
  let tempDir: string;
  let git: GitContext;

  beforeAll(async () => {
    git = {
      runtime: createNodeAdapters(),
    };
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-highlevel-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function initRepoWithCommit(path: string): Promise<WorktreeRepo> {
    const repo = await initRepo(git, path);
    if ('workdir' in repo) {
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);
      await writeFile(join(path, 'README.md'), '# Test');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Initial commit' });
      return repo;
    }
    throw new Error('Expected worktree repo');
  }

  describe('add', () => {
    it('should add a single file', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        await writeFile(join(repoPath, 'test.txt'), 'hello');
        await tg.add(repo, 'test.txt');

        const status = await tg.status(repo);
        expect(status.entries.some((e) => e.path === 'test.txt' && e.index === 'A')).toBe(true);
      }
    });

    it('should add multiple files', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        await writeFile(join(repoPath, 'file1.txt'), 'hello1');
        await writeFile(join(repoPath, 'file2.txt'), 'hello2');
        await tg.add(repo, ['file1.txt', 'file2.txt']);

        const status = await tg.status(repo);
        expect(status.entries.some((e) => e.path === 'file1.txt' && e.index === 'A')).toBe(true);
        expect(status.entries.some((e) => e.path === 'file2.txt' && e.index === 'A')).toBe(true);
      }
    });

    it('should add all files with --all', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        await writeFile(join(repoPath, 'file1.txt'), 'hello1');
        await writeFile(join(repoPath, 'file2.txt'), 'hello2');
        await tg.add(repo, '.', { all: true });

        const status = await tg.status(repo);
        expect(status.entries.filter((e) => e.index === 'A').length).toBe(2);
      }
    });
  });

  describe('branch', () => {
    it('should list branches', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const branches = await tg.branchList(repo);
      expect(branches.length).toBeGreaterThan(0);
      expect(branches.some((b) => b.current)).toBe(true);
    });

    it('should get current branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepo(git, repoPath, { initialBranch: 'main' });

      if ('workdir' in repo) {
        await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
        await tg.raw(repo, ['config', 'user.name', 'Test User']);
        await writeFile(join(repoPath, 'README.md'), '# Test');
        await tg.add(repo, 'README.md');
        await tg.commit(repo, { message: 'Initial commit' });

        const current = await tg.branchCurrent(repo);
        expect(current).toBe('main');
      }
    });

    it('should create a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.branchCreate(repo, 'feature');
      const branches = await tg.branchList(repo);
      expect(branches.some((b) => b.name === 'feature')).toBe(true);
    });

    it('creates a branch and then sets its upstream', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      const base = await tg.branchCurrent(repo);
      if (!base) {
        throw new Error('expected a current branch');
      }

      await tg.branchCreate(repo, 'feature', { startPoint: 'HEAD' });
      await tg.branchSetUpstream(repo, 'feature', base);
      const branches = await tg.branchList(repo);
      expect(branches.some((b) => b.name === 'feature')).toBe(true);
      const upstream = await tg.raw(repo, ['rev-parse', '--abbrev-ref', 'feature@{upstream}']);
      expect(upstream.stdout.trim()).toBe(base);
    });

    it('refuses the removed setUpstreamTo option before running Git', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await expect(
        tg.branchCreate(repo, 'feature', { setUpstreamTo: 'main' } as never),
      ).rejects.toThrow(GitArgumentError);
      const branches = await tg.branchList(repo);
      expect(branches.some((b) => b.name === 'feature')).toBe(false);
    });

    it('refuses new branch names that check_refname_format rejects before running Git', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      for (const name of ['a..b', 'HEAD', 'x.lock', 'a b', 'a@{b']) {
        await expect(tg.branchCreate(repo, name)).rejects.toThrow(GitArgumentError);
      }
      await tg.branchCreate(repo, 'topic');
      // @ts-expect-error -- the literal branch name is refused in the types too.
      await expect(tg.branchRename(repo, 'topic', 'bad/')).rejects.toThrow(GitArgumentError);
      // Only the exact name HEAD is reserved.
      await tg.branchCreate(repo, 'x/HEAD');
      const branches = await tg.branchList(repo);
      expect(branches.map((b) => b.name).sort()).toContain('x/HEAD');
      expect(branches.some((b) => b.name === 'topic')).toBe(true);
    });

    it('refuses sort keys that ref_sorting_options rejects before running Git', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      for (const sort of ['', 'bogus', '-', 'objectname:short=0', 'color:bogus', 'align']) {
        await expect(tg.branchList(repo, { sort })).rejects.toThrow(GitArgumentError);
      }
      const branches = await tg.branchList(repo, { sort: '-v:committerdate' });
      expect(branches.length).toBeGreaterThan(0);
    });

    it('should delete a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.branchCreate(repo, 'to-delete');
      await tg.branchDelete(repo, 'to-delete');

      const branches = await tg.branchList(repo);
      expect(branches.some((b) => b.name === 'to-delete')).toBe(false);
    });

    it('should rename a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.branchCreate(repo, 'old-name');
      await tg.branchRename(repo, 'old-name', 'new-name');

      const branches = await tg.branchList(repo);
      expect(branches.some((b) => b.name === 'old-name')).toBe(false);
      expect(branches.some((b) => b.name === 'new-name')).toBe(true);
    });

    it('returns the tip subject with verbose, and only then', async () => {
      const repo = await initRepoWithCommit(join(tempDir, 'repo'));

      const plain = await tg.branchList(repo);
      expect(plain[0]).not.toHaveProperty('subject');
      const verbose = await tg.branchList(repo, { verbose: true });
      expect(verbose.map((b) => b.subject)).toEqual(['Initial commit']);
      expect(verbose[0]?.commit).toBe(plain[0]?.commit);
    });

    it('abbreviates the commit as --abbrev does for -v', async () => {
      const repo = await initRepoWithCommit(join(tempDir, 'repo'));
      const full = (await tg.revParse(repo, 'HEAD')).trim();

      // git branch -v --abbrev=<n>: 0 is the full name, below 4 is 4, past the length is full.
      for (const [abbrev, length] of [
        [0, full.length],
        [1, 4],
        [-1, 4],
        [12, 12],
        [full.length + 10, full.length],
      ] as const) {
        const [branch] = await tg.branchList(repo, { abbrev });
        expect(branch?.commit).toBe(full.slice(0, length));
      }
      for (const abbrev of [1.5, 2 ** 31, -(2 ** 31) - 1, Number.NaN]) {
        await expect(tg.branchList(repo, { abbrev })).rejects.toThrow(GitArgumentError);
      }
    });

    it('keeps trailing whitespace in the verbose subject', async () => {
      const repo = await initRepoWithCommit(join(tempDir, 'repo'));
      await tg.raw(repo, [
        'commit',
        '--allow-empty',
        '--cleanup=verbatim',
        '-m',
        ' lead  trail \t',
      ]);
      const [branch] = await tg.branchList(repo, { verbose: true });
      expect(branch?.subject).toBe(' lead  trail \t');
    });

    it('reports the verbose subject exactly as Git prints it, a trailing CR included', async () => {
      const repo = await initRepoWithCommit(join(tempDir, 'repo'));
      await tg.raw(repo, ['commit', '--allow-empty', '--cleanup=verbatim', '-m', 'tail\r']);
      const printed = await tg.raw(repo, [
        'for-each-ref',
        '--format=%(contents:subject)%00',
        'refs/heads/',
      ]);
      const [branch] = await tg.branchList(repo, { verbose: true });
      // Git 2.25 keeps the CR at the end of the subject; later versions drop it.
      expect(branch?.subject).toBe(printed.stdout.split('\0')[0]);
    });
  });

  describe('checkout', () => {
    it('should checkout a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.branchCreate(repo, 'feature');
      await tg.checkout(repo, 'feature');

      const current = await tg.branchCurrent(repo);
      expect(current).toBe('feature');
    });

    it('should create and checkout a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.checkout(repo, 'new-feature', { createBranch: true });

      const current = await tg.branchCurrent(repo);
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
      await tg.checkout(repo, ['README.md']);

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
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Second commit' });

      // Modify file again (not committed)
      await writeFile(filePath, 'third version');

      // Checkout from HEAD (the committed version)
      await tg.checkout(repo, ['README.md'], { source: 'HEAD' });

      // File should be restored to HEAD state
      const afterCheckout = await readFile(filePath, 'utf8');
      expect(afterCheckout).toBe('second version');
    });

    it('should checkout files from specific commit hash', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      const filePath = join(repoPath, 'README.md');

      // Get the first commit hash
      const logs = await tg.log(repo, { maxCount: 1 });
      const firstCommitHash = logs[0]!.hash;

      // Create second commit
      await writeFile(filePath, 'second version');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Second commit' });

      // Checkout from first commit using hash
      await tg.checkout(repo, ['README.md'], { source: firstCommitHash });

      const afterCheckout = await readFile(filePath, 'utf8');
      expect(afterCheckout).toBe('# Test');
    });
  });

  describe('commit', () => {
    it('shows what would be committed with commitDryRun, as git commit --dry-run', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      expect(await tg.commitDryRun(repo)).toEqual({ committable: false, entries: [] });

      await writeFile(join(repoPath, 'README.md'), 'changed');
      await writeFile(join(repoPath, 'new.txt'), 'new');
      await tg.raw(repo, ['mv', 'README.md', 'MOVED.md']);
      await writeFile(join(repoPath, 'MOVED.md'), 'changed again');
      const staged = await tg.commitDryRun(repo);
      expect(staged.committable).toBe(true);
      expect(staged.entries).toEqual([
        { path: 'MOVED.md', index: 'R', workdir: 'M', originalPath: 'README.md' },
        { path: 'new.txt', index: '?', workdir: '?' },
      ]);
      expect((await tg.commitDryRun(repo, { untrackedFiles: 'no' })).entries).toHaveLength(1);
      const all = await tg.commitDryRun(repo, { all: true, untrackedFiles: 'no' });
      // The rewritten file no longer pairs with the old one.
      expect(all.entries).toEqual([
        { path: 'MOVED.md', index: 'A', workdir: '.' },
        { path: 'README.md', index: 'D', workdir: '.' },
      ]);
      // Nothing was committed.
      expect((await tg.raw(repo, ['rev-list', '--count', 'HEAD'])).stdout.trim()).toBe('1');
    });

    it('refuses the commitDryRun combinations Git refuses, and throws on other failures', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await expect(
        // @ts-expect-error -- Git refuses paths with -a
        tg.commitDryRun(repo, { all: true, paths: ['README.md'] }),
      ).rejects.toThrow(GitArgumentError);
      // @ts-expect-error -- include needs paths or a pathspec file
      await expect(tg.commitDryRun(repo, { include: true })).rejects.toThrow(GitArgumentError);
      await expect(tg.commitDryRun(repo, { paths: ['missing.txt'] })).rejects.toThrow(GitError);
      // The error line is recognised also when Git would print translated messages.
      const localized = {
        ...git,
        localizedMessages: true,
        env: { LANGUAGE: 'de', LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' },
      };
      const localRepo = await tg.openRepo(localized, repoPath);
      await expect(tg.commitDryRun(localRepo, { paths: ['missing.txt'] })).rejects.toThrow(
        GitError,
      );
      // Nothing to amend on an unborn branch: Git dies (exit 128).
      const unborn = await initRepo(git, join(tempDir, 'unborn'));
      if (!('workdir' in unborn)) {
        throw new Error('Expected worktree repo');
      }
      await expect(tg.commitDryRun(unborn, { amend: true })).rejects.toThrow(GitError);
    });

    it('lists unmerged paths in commitDryRun with the exit code Git gives', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await tg.raw(repo, ['switch', '-c', 'side']);
      await writeFile(join(repoPath, 'README.md'), 'side');
      await tg.raw(repo, ['commit', '-am', 'side']);
      await tg.raw(repo, ['switch', '-']);
      await writeFile(join(repoPath, 'README.md'), 'main');
      await tg.raw(repo, ['commit', '-am', 'main']);
      await expect(tg.merge(repo, 'side')).rejects.toThrow(GitError);

      const unmerged = await tg.commitDryRun(repo);
      expect(unmerged.committable).toBe(false);
      expect(unmerged.entries).toEqual([
        expect.objectContaining({ path: 'README.md', index: 'U', workdir: 'U' }),
      ]);
      // Another staged change makes Git answer committable, unmerged paths or not.
      await writeFile(join(repoPath, 'new.txt'), 'new');
      await tg.add(repo, 'new.txt');
      const mixed = await tg.commitDryRun(repo);
      expect(mixed.committable).toBe(true);
      expect(mixed.entries.map((entry) => `${entry.index}${entry.workdir} ${entry.path}`)).toEqual([
        'UU README.md',
        'A. new.txt',
      ]);
    });

    it('commits only the listed paths, as git commit -- <paths>', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await writeFile(join(repoPath, 'a.txt'), 'a');
      await writeFile(join(repoPath, 'b.txt'), 'b');
      await tg.add(repo, ['a.txt', 'b.txt']);
      await writeFile(join(repoPath, 'a.txt'), 'a2');

      await tg.commit(repo, { message: 'only a', paths: ['a.txt'] });
      const shown = await tg.raw(repo, ['show', '--name-only', '--format=', 'HEAD']);
      expect(shown.stdout).toBe('a.txt\n');
      expect((await tg.raw(repo, ['show', 'HEAD:a.txt'])).stdout).toBe('a2');
      const staged = await tg.raw(repo, ['diff', '--cached', '--name-only']);
      expect(staged.stdout).toBe('b.txt\n');

      await writeFile(join(repoPath, 'README.md'), 'changed');
      await tg.commit(repo, { message: 'include', paths: ['README.md'], include: true });
      const both = await tg.raw(repo, ['show', '--name-only', '--format=', 'HEAD']);
      expect(both.stdout).toBe('README.md\nb.txt\n');

      await writeFile(join(repoPath, '-x'), 'dash');
      await writeFile(join(repoPath, 'c.txt'), 'c');
      await tg.add(repo, ['c.txt']);
      await tg.add(repo, '-x');
      await tg.commit(repo, { message: 'only dash', paths: ['-x'], only: true });
      const dash = await tg.raw(repo, ['show', '--name-only', '--format=', 'HEAD']);
      expect(dash.stdout).toBe('-x\n');
      const left = await tg.raw(repo, ['diff', '--cached', '--name-only']);
      expect(left.stdout).toBe('c.txt\n');
    });

    it('refuses paths with all, an empty path, and include without paths', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await expect(
        // @ts-expect-error -- Git refuses paths with -a
        tg.commit(repo, { message: 'm', all: true, paths: ['README.md'] }),
      ).rejects.toThrow(GitArgumentError);
      await expect(tg.commit(repo, { message: 'm', paths: [''] })).rejects.toThrow(
        GitArgumentError,
      );
      await expect(
        tg.commit(repo, { message: 'm', fixup: 'reword:HEAD', paths: ['README.md'] }),
      ).rejects.toThrow(GitArgumentError);
      // @ts-expect-error -- include needs paths or a pathspec file
      await expect(tg.commit(repo, { message: 'm', include: true, paths: [] })).rejects.toThrow(
        GitArgumentError,
      );
    });

    it('refuses authors and dates that Git refuses before running Git', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      const head = (await tg.raw(repo, ['rev-parse', 'HEAD'])).stdout;
      const run = vi.spyOn(CliRunner.prototype, 'run');
      try {
        for (const opts of [
          { author: 'x>' },
          { author: ' <a@example.test>' },
          { date: 'friday' },
          { date: 'never' },
          { date: 'never jan' },
          { date: new Date(Number.NaN) },
        ]) {
          await expect(
            tg.commit(repo, { message: 'refused', allowEmpty: true, ...opts }),
          ).rejects.toThrow(GitArgumentError);
        }
        // Refused before any Git process starts.
        expect(run).not.toHaveBeenCalled();
        await tg.raw(repo, ['rev-parse', 'HEAD']);
        expect(run).toHaveBeenCalled();
      } finally {
        run.mockRestore();
      }
      expect((await tg.raw(repo, ['rev-parse', 'HEAD'])).stdout).toBe(head);
      await tg.commit(repo, {
        message: 'dated',
        allowEmpty: true,
        author: 'A U Thor <author@example.test>',
        date: new Date(1_700_000_000_000),
      });
      const log = await tg.raw(repo, ['log', '-1', '--format=%an|%ae|%at']);
      expect(log.stdout.trim()).toBe('A U Thor|author@example.test|1700000000');
    });

    it('should create a commit', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
        await tg.raw(repo, ['config', 'user.name', 'Test User']);
        await writeFile(join(repoPath, 'test.txt'), 'hello');
        await tg.add(repo, 'test.txt');

        const result = await tg.commitEx(repo, { message: 'Add test file' });

        expect(result.hash).toBeTruthy();
        expect(result.summary).toBe('Add test file');
      }
    });

    it('should create empty commit with allowEmpty', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const result = await tg.commitEx(repo, {
        message: 'Empty commit',
        allowEmpty: true,
      });

      expect(result.hash).toBeTruthy();
      expect(result.summary).toBe('Empty commit');
    });
  });

  describe('diff', () => {
    it('gives paths relative to a directory with relative, as git diff --relative', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await mkdir(join(repoPath, 'sub'));
      await mkdir(join(repoPath, 'subway'));
      await writeFile(join(repoPath, 'sub', 'a.txt'), 'a');
      await writeFile(join(repoPath, 'subway', 'b.txt'), 'b');
      await tg.add(repo, ['sub/a.txt', 'subway/b.txt']);
      await tg.raw(repo, ['commit', '-m', 'dirs']);
      await writeFile(join(repoPath, 'sub', 'a.txt'), 'a2');
      await writeFile(join(repoPath, 'subway', 'b.txt'), 'b2');
      await writeFile(join(repoPath, 'README.md'), 'changed');

      const sub = await tg.openRepo(git, join(repoPath, 'sub'));
      expect(await tg.diff(sub, undefined, { nameOnly: true })).toEqual([
        'README.md',
        'sub/a.txt',
        'subway/b.txt',
      ]);
      expect(await tg.diff(sub, undefined, { nameOnly: true, relative: true })).toEqual(['a.txt']);
      expect(await tg.diff(repo, undefined, { nameOnly: true, relative: 'sub/' })).toEqual([
        'a.txt',
      ]);
      // Git matches the string as a plain prefix.
      expect(await tg.diff(repo, undefined, { nameOnly: true, relative: 'sub' })).toEqual([
        'a.txt',
        'way/b.txt',
      ]);
      expect(await tg.diff(repo, undefined, { nameOnly: true, relative: '' })).toHaveLength(3);
      const ex = await tg.diffEx(sub, undefined, { relative: true });
      expect(ex.files.map((f) => f.path)).toEqual(['a.txt']);
    });

    it('pairs the counts of an unmerged path with relative, which Git prints from the top', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await mkdir(join(repoPath, 'sub'));
      await writeFile(join(repoPath, 'sub', 'a.txt'), 'base\n');
      await tg.add(repo, 'sub/a.txt');
      await tg.raw(repo, ['commit', '-m', 'base']);
      const main = (await tg.raw(repo, ['symbolic-ref', '--short', 'HEAD'])).stdout.trim();
      await tg.raw(repo, ['checkout', '-b', 'other']);
      await writeFile(join(repoPath, 'sub', 'a.txt'), 'other\n');
      await tg.raw(repo, ['commit', '-am', 'other']);
      await tg.raw(repo, ['checkout', main]);
      await writeFile(join(repoPath, 'sub', 'a.txt'), 'main\n');
      await tg.raw(repo, ['commit', '-am', 'main']);
      await tg.raw(repo, ['merge', 'other']);

      const sub = await tg.openRepo(git, join(repoPath, 'sub'));
      for (const relative of [true, 'sub/'] as const) {
        const handle = relative === true ? sub : repo;
        const { files } = await tg.diffEx(handle, undefined, { relative });
        expect(files.map((f) => [f.status, f.path])).toEqual([
          ['U', 'a.txt'],
          ['M', 'a.txt'],
        ]);
        expect(files[0]).toMatchObject({ additions: 0, deletions: 0 });
      }
    });

    it('should show diff of working tree changes', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'README.md'), '# Updated Test');

      const result = await tg.diff(repo);
      expect(result.raw).toContain('Updated');
    });

    it('should show staged diff', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'README.md'), '# Staged Test');
      await tg.add(repo, 'README.md');

      const result = await tg.diff(repo, undefined, { staged: true });
      expect(result.raw).toContain('Staged');
    });

    it('should show name-status diff', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'README.md'), '# Modified');
      await tg.add(repo, 'README.md');

      const result = await tg.diff(repo, undefined, { staged: true, nameStatus: true });
      expect(result.files.length).toBeGreaterThan(0);
      expect(result.files.some((f) => f.path === 'README.md')).toBe(true);
    });
  });

  describe('reset', () => {
    it('should reset staged files', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'new.txt'), 'new file');
      await tg.add(repo, 'new.txt');

      let status = await tg.status(repo);
      expect(status.entries.some((e) => e.path === 'new.txt' && e.index === 'A')).toBe(true);

      await tg.reset(repo);

      status = await tg.status(repo);
      expect(status.entries.some((e) => e.path === 'new.txt' && e.index === '?')).toBe(true);
    });

    it('takes the target as a revision even when a path has the same name', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await tg.raw(repo, ['branch', 'topic']);
      await writeFile(join(repoPath, 'topic'), 'a file named like the branch');
      await tg.add(repo, 'topic');
      await tg.raw(repo, ['commit', '-m', 'add topic']);

      await tg.reset(repo, 'topic', { mode: 'hard' });

      const head = await tg.raw(repo, ['rev-parse', 'HEAD', 'topic']);
      const [current, topic] = head.stdout.trim().split('\n');
      expect(current).toBe(topic);
    });

    it('resets only the listed paths in the index, as git reset [<commit>] -- <paths>', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await writeFile(join(repoPath, 'a.txt'), 'a');
      await writeFile(join(repoPath, 'b.txt'), 'b');
      await tg.add(repo, ['a.txt', 'b.txt']);

      await tg.reset(repo, undefined, { paths: ['a.txt'] });
      let staged = await tg.raw(repo, ['diff', '--cached', '--name-only']);
      expect(staged.stdout).toBe('b.txt\n');

      await tg.raw(repo, ['commit', '-m', 'add b']);
      await writeFile(join(repoPath, 'README.md'), 'changed');
      await tg.add(repo, 'README.md');
      await tg.reset(repo, 'HEAD~1', { paths: ['b.txt', 'README.md'] });
      staged = await tg.raw(repo, ['diff', '--cached', '--name-status']);
      expect(staged.stdout).toBe('D\tb.txt\n');
      expect(await readFile(join(repoPath, 'b.txt'), 'utf8')).toBe('b');
    });

    it('refuses paths with a mode Git refuses, an empty path, and a pathspec file', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      // @ts-expect-error -- Git refuses a hard reset with paths
      await expect(tg.reset(repo, 'HEAD', { mode: 'hard', paths: ['README.md'] })).rejects.toThrow(
        GitArgumentError,
      );
      await expect(tg.reset(repo, 'HEAD', { paths: [''] })).rejects.toThrow(GitArgumentError);
      await expect(
        // @ts-expect-error -- a pathspec file cannot be combined with paths
        tg.reset(repo, 'HEAD', { pathspecFromFile: 'list.txt', paths: ['README.md'] }),
      ).rejects.toThrow(GitArgumentError);
      await expect(tg.reset(repo, 'HEAD', { mode: 'mixed', paths: [] })).resolves.toBeUndefined();
    });

    it('passes a path that looks like an option after --, and accepts mixed with paths', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await writeFile(join(repoPath, '--hard'), 'dash');
      await writeFile(join(repoPath, 'a.txt'), 'a');
      await tg.add(repo, '--hard');
      await tg.add(repo, 'a.txt');
      await tg.reset(repo, undefined, { paths: ['--hard'] });
      expect((await tg.raw(repo, ['diff', '--cached', '--name-only'])).stdout).toBe('a.txt\n');
      await tg.reset(repo, 'HEAD', { mode: 'mixed', paths: ['a.txt'] });
      expect((await tg.raw(repo, ['diff', '--cached', '--name-only'])).stdout).toBe('');
    });
  });

  describe('cherryPick and revert control actions', () => {
    it('continue and abort without commits, as git cherry-pick --continue', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await tg.raw(repo, ['switch', '-c', 'side']);
      await writeFile(join(repoPath, 'README.md'), 'side');
      await tg.raw(repo, ['commit', '-am', 'side']);
      await tg.raw(repo, ['switch', '-']);
      await writeFile(join(repoPath, 'README.md'), 'main');
      await tg.raw(repo, ['commit', '-am', 'main']);

      await expect(tg.cherryPick(repo, 'side')).rejects.toThrow(GitError);
      await writeFile(join(repoPath, 'README.md'), 'resolved');
      await tg.add(repo, 'README.md');
      await tg.cherryPick(repo, { continue: true });
      expect((await tg.raw(repo, ['log', '-1', '--format=%s'])).stdout).toBe('side\n');

      await expect(tg.revert(repo, 'HEAD~1')).rejects.toThrow(GitError);
      await tg.revert(repo, { abort: true });
      expect((await tg.raw(repo, ['status', '--porcelain'])).stdout).toBe('');
      // Continuing commits the prepared message without an editor, also on Git 2.25.
      await expect(tg.revert(repo, 'HEAD~1')).rejects.toThrow(GitError);
      await writeFile(join(repoPath, 'README.md'), 'reverted');
      await tg.add(repo, 'README.md');
      await tg.revert(repo, { continue: true });
      expect((await tg.raw(repo, ['log', '-1', '--format=%s'])).stdout).toMatch(/^Revert "main"/);
      // The commits form still takes the control options.
      await expect(tg.cherryPick(repo, [], { continue: true })).rejects.toThrow(GitError);
      await expect(
        // @ts-expect-error -- the control form takes its options once
        tg.cherryPick(repo, { continue: true }, { quit: true }),
      ).rejects.toThrow(GitArgumentError);
    });

    it('continue and skip open no editor for a sequence started with edit', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      // An editor that fails, so a step that opens one fails the call.
      await tg.raw(repo, ['config', 'core.editor', 'false']);
      await tg.raw(repo, ['switch', '-c', 'side']);
      await writeFile(join(repoPath, 'README.md'), 'side');
      await tg.raw(repo, ['commit', '-am', 'side one']);
      await writeFile(join(repoPath, 'two.txt'), 'two');
      await tg.add(repo, 'two.txt');
      await tg.raw(repo, ['commit', '-m', 'side two']);
      await writeFile(join(repoPath, 'three.txt'), 'three');
      await tg.add(repo, 'three.txt');
      await tg.raw(repo, ['commit', '-m', 'side three']);
      await tg.raw(repo, ['switch', '-']);
      await writeFile(join(repoPath, 'README.md'), 'main');
      await tg.raw(repo, ['commit', '-am', 'main']);

      await expect(tg.cherryPick(repo, ['side~2', 'side~1'], { edit: true })).rejects.toThrow(
        GitError,
      );
      await writeFile(join(repoPath, 'README.md'), 'resolved');
      await tg.add(repo, 'README.md');
      await tg.cherryPick(repo, { continue: true });
      expect((await tg.raw(repo, ['log', '-2', '--format=%s'])).stdout).toBe(
        'side two\nside one\n',
      );

      await tg.raw(repo, ['reset', '--hard', 'main']);
      await expect(tg.cherryPick(repo, ['side~2', 'side'], { edit: true })).rejects.toThrow(
        GitError,
      );
      await tg.cherryPick(repo, { skip: true });
      expect((await tg.raw(repo, ['log', '-1', '--format=%s'])).stdout).toBe('side three\n');

      await tg.raw(repo, ['reset', '--hard', 'main']);
      await expect(tg.cherryPick(repo, ['side~2', 'side'])).rejects.toThrow(GitError);
      await tg.cherryPick(repo, { quit: true });
      expect(
        (await tg.raw(repo, ['rev-parse', '-q', '--verify', 'CHERRY_PICK_HEAD'])).exitCode,
      ).toBe(1);
    });
  });

  describe('a removed repository directory', () => {
    it('names the directory, not the program, in the spawn failure', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await rm(repoPath, { recursive: true, force: true });
      const error = await tg.status(repo).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).kind).toBe('SpawnFailed');
      expect((error as GitError).message).toMatch(
        /^The repository directory does not exist: .*repo \(/,
      );
      // Replaced by a file: Node says only `spawn ENOTDIR`.
      await writeFile(repoPath, 'not a directory');
      const notDirectory = await tg.status(repo).catch((e: unknown) => e);
      expect((notDirectory as GitError).message).toMatch(
        /^The repository directory is not a directory: .*repo \(/,
      );
    });
  });

  describe('rm', () => {
    it('should remove a file from index', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.rm(repo, 'README.md', { cached: true });

      const status = await tg.status(repo);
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
      await tg.stashPush(repo, { message: 'WIP', includeUntracked: true });

      const status = await tg.status(repo);
      expect(status.entries.length).toBe(0);

      const stashes = await tg.stashList(repo);
      expect(stashes.length).toBeGreaterThanOrEqual(1);
    });

    it('should pop stashed changes', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'README.md'), '# Stashed changes');
      await tg.stashPush(repo);
      await tg.stashPop(repo);

      const status = await tg.status(repo);
      expect(status.entries.some((e) => e.path === 'README.md')).toBe(true);
    });

    it('reports whether a stash was saved and which entry was dropped', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      // Git exits with 0 when there is nothing to save, and leaves the stash as it was.
      expect(await tg.stashPush(repo)).toEqual({ saved: false });
      expect(await tg.stashPush(repo, { quiet: true })).toEqual({ saved: undefined });

      await writeFile(join(repoPath, 'README.md'), 'first');
      expect(await tg.stashPush(repo, { message: 'first\nAdd line' })).toEqual({ saved: true });
      await writeFile(join(repoPath, 'README.md'), 'second');
      expect(await tg.stashPush(repo, { quiet: true })).toEqual({ saved: undefined });
      await writeFile(join(repoPath, 'README.md'), 'third');
      // A path that Git would print inside the status pop shows before `Dropped ...`.
      await writeFile(join(repoPath, 'Dropped refs (x)'), 'untracked');
      expect(await tg.stashPush(repo, { includeUntracked: true })).toEqual({ saved: true });
      const [third, second, first] = await tg.stashList(repo);

      expect(await tg.stashDrop(repo, 1)).toEqual({ dropped: second?.commit });
      expect(await tg.stashPop(repo)).toEqual({ dropped: third?.commit });
      await rm(join(repoPath, 'Dropped refs (x)'));
      await tg.restore(repo, 'README.md');
      expect(await tg.stashPop(repo, { index: 0 })).toEqual({ dropped: first?.commit });
      expect(await tg.stashList(repo)).toEqual([]);
    });

    it('tells from a failed stashPush whether Git saved the entry first', async () => {
      const saved = 'Saved working directory and index state WIP on main: 1234567 Initial\n';
      const node = createNodeAdapters();
      const spawn = vi
        .fn()
        .mockResolvedValueOnce({
          stdout: saved,
          stderr: 'fatal: could not remove x\n',
          exitCode: 128,
          aborted: false,
        })
        .mockResolvedValueOnce({
          stdout: '',
          stderr: 'fatal: bad\n',
          exitCode: 128,
          aborted: false,
        });
      const repo = createWorktreeRepo(
        new CliRunner({ ...node, exec: { ...node.exec, spawn } }),
        tempDir,
      );
      // Git saves the entry, then its own clean fails: the call throws with the entry stored.
      const failed = await tg.stashPush(repo, { includeUntracked: true }).catch((e: unknown) => e);
      expect(failed).toBeInstanceOf(GitError);
      expect((failed as GitError).stashSaved()).toBe(true);
      const early = await tg.stashPush(repo).catch((e: unknown) => e);
      expect((early as GitError).stashSaved()).toBe(false);
      // Only the output of `git stash push` counts.
      const other = new GitError('NonZeroExit', 'failed', {
        argv: ['git', '-C', '/repo', 'commit', '-m', 'stash push'],
        stdout: saved,
      });
      expect(other.stashSaved()).toBe(false);
      // A bare `-c http.extraHeader` hides every later word in the redacted argv, the command
      // included; the check reads the argv before redaction.
      const hidden = new GitError('NonZeroExit', 'failed', {
        argv: ['git', '-c', 'http.extraHeader', '-C', '/repo', 'stash', 'push'],
        stdout: saved,
      });
      expect(hidden.context.argv).not.toContain('stash');
      expect(hidden.stashSaved()).toBe(true);
    });

    it('selects stash entries by number and refuses indexes Git would not read as one', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await writeFile(join(repoPath, 'README.md'), 'first');
      await tg.stashPush(repo, { message: 'first' });
      await writeFile(join(repoPath, 'README.md'), 'second');
      await tg.stashPush(repo, { message: 'second' });

      // Git reads a fraction as a reflog date, which selects an entry instead of failing.
      const byDate = await tg.raw(repo, ['rev-parse', '--verify', '-q', 'stash@{1.5}']);
      expect(byDate.exitCode).toBe(0);
      // Nine or more digits are a timestamp, not an entry number.
      const byTime = await tg.raw(repo, ['rev-parse', '--verify', '-q', 'stash@{100000000}']);
      expect(byTime.exitCode).toBe(0);

      for (const index of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 100_000_000]) {
        await expect(tg.stashApply(repo, { index })).rejects.toThrow(GitArgumentError);
        await expect(tg.stashPop(repo, { index })).rejects.toThrow(GitArgumentError);
        await expect(tg.stashDrop(repo, index)).rejects.toThrow(GitArgumentError);
      }
      expect((await tg.stashList(repo)).map((entry) => entry.message)).toEqual(['second', 'first']);

      // The largest entry number is passed to Git, which reports the missing entry itself.
      const largest = await tg
        .stashApply(repo, { index: 99_999_999 })
        .catch((error: unknown) => error);
      expect(largest).toBeInstanceOf(GitError);
      expect(largest).not.toBeInstanceOf(GitArgumentError);

      await tg.stashDrop(repo, 1);
      expect((await tg.stashList(repo)).map((entry) => entry.message)).toEqual(['second']);
    });

    it('refuses an empty path, which Git rejects as a pathspec', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      await writeFile(join(repoPath, 'README.md'), 'changed');

      const native = await tg.raw(repo, ['stash', 'push', '--', '']);
      expect(native.exitCode).not.toBe(0);
      await expect(tg.stashPush(repo, { paths: ['README.md', ''] })).rejects.toThrow(
        GitArgumentError,
      );
      expect(await tg.stashList(repo)).toEqual([]);

      await tg.stashPush(repo, { paths: ['README.md'] });
      expect(await tg.stashList(repo)).toHaveLength(1);
    });
  });

  describe('switch', () => {
    it('should switch branches', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.branchCreate(repo, 'feature');
      await tg.switch(repo, 'feature');

      const current = await tg.branchCurrent(repo);
      expect(current).toBe('feature');
    });

    it('should create and switch to a branch', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.switch(repo, 'new-feature', { create: true });

      const current = await tg.branchCurrent(repo);
      expect(current).toBe('new-feature');
    });
  });

  describe('tag', () => {
    it('should list tags', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.tagCreate(repo, 'v1.0.0');
      const tags = await tg.tagList(repo);

      expect(tags).toContain('v1.0.0');
    });

    it('should create annotated tag', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.tagCreate(repo, 'v1.0.0', { message: 'Release 1.0.0' });
      const info = await tg.tagShow(repo, 'v1.0.0');

      expect(info?.annotated).toBe(true);
      expect(info?.message).toBe('Release 1.0.0\n');
    });

    it('should delete a tag', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.tagCreate(repo, 'to-delete');
      await tg.tagDelete(repo, 'to-delete');

      const tags = await tg.tagList(repo);
      expect(tags).not.toContain('to-delete');
    });
  });

  describe('merge', () => {
    it('should merge branches', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      // Get the current branch name (might be master or main)
      const mainBranch = await tg.branchCurrent(repo);
      expect(mainBranch).not.toBeNull();
      if (!mainBranch) {
        throw new Error('Expected main branch to be set');
      }

      // Create feature branch and add a commit
      await tg.switch(repo, 'feature', { create: true });
      await writeFile(join(repoPath, 'feature.txt'), 'feature content');
      await tg.add(repo, 'feature.txt');
      await tg.commit(repo, { message: 'Add feature' });

      // Switch back to original branch and merge
      await tg.switch(repo, mainBranch);
      const result = await tg.mergeEx(repo, 'feature');

      expect(result.success).toBe(true);
      expect(result.fastForward).toBe(true);
    });
  });

  describe('show', () => {
    it('should show commit details', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const output = await tg.show(repo, 'HEAD');
      expect(output).toContain('Initial commit');
    });
  });

  describe('clean', () => {
    it('should clean untracked files with dry-run', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'untracked.txt'), 'untracked');
      const cleaned = await tg.clean(repo, { force: true, dryRun: true });

      expect(cleaned).toContain('untracked.txt');
    });
  });

  describe('mv', () => {
    it('should move a file', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await tg.mv(repo, 'README.md', 'DOCS.md');

      const status = await tg.status(repo);
      expect(status.entries.some((e) => e.path === 'DOCS.md')).toBe(true);
    });
  });

  describe('restore', () => {
    it('should restore staged file', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await writeFile(join(repoPath, 'new.txt'), 'new content');
      await tg.add(repo, 'new.txt');

      await tg.restore(repo, 'new.txt', { staged: true });

      const status = await tg.status(repo);
      expect(status.entries.some((e) => e.path === 'new.txt' && e.index === '?')).toBe(true);
    });
  });

  describe('revParse', () => {
    it('should resolve HEAD to SHA', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const sha = await tg.revParse(repo, 'HEAD');
      expect(sha).toMatch(SHA40_REGEX);
    });

    it('should return undefined for a missing commit with verify and quiet', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);
      const missing = '1234567890123456789012345678901234567890';

      await expect(
        tg.revParse(repo, `${missing}^{commit}`, { verify: true, quiet: true }),
      ).resolves.toBeUndefined();
      await expect(tg.revParse(repo, `${missing}^{commit}`, { verify: true })).rejects.toThrow();

      const head = await tg.revParse(repo, 'HEAD');
      await expect(tg.revParse(repo, 'HEAD^{commit}', { verify: true, quiet: true })).resolves.toBe(
        head,
      );
    });

    it('should reject quiet without verify', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      await expect(tg.revParse(repo, 'HEAD', { quiet: true } as never)).rejects.toThrow(
        'revParse: quiet requires verify',
      );
    });

    it('should resolve HEAD with short option', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const shortSha = await tg.revParse(repo, 'HEAD', { short: true });
      expect(shortSha.length).toBeLessThan(40);
      expect(shortSha).toMatch(HEX_STRING_REGEX);
    });

    it('should resolve HEAD with specific short length', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const shortSha = await tg.revParse(repo, 'HEAD', { short: 8 });
      expect(shortSha.length).toBeLessThanOrEqual(8);
    });

    it('should get branch name with abbrevRef', async () => {
      const repoPath = join(tempDir, 'repo');
      await initRepo(git, repoPath, { initialBranch: 'main' });
      const repo = await tg.openRepo(git, repoPath);

      if ('workdir' in repo) {
        await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
        await tg.raw(repo, ['config', 'user.name', 'Test User']);
        await writeFile(join(repoPath, 'README.md'), '# Test');
        await tg.add(repo, 'README.md');
        await tg.commit(repo, { message: 'Initial commit' });

        const branchName = await tg.revParse(repo, 'HEAD', { abbrevRef: true });
        expect(branchName).toBe('main');
      }
    });

    it('should get git directory path', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const gitDir = await tg.revParse(repo, { gitDir: true });
      expect(gitDir).toContain('.git');
    });

    it('should get repository toplevel', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const toplevel = await tg.revParse(repo, { showToplevel: true });
      expect(toplevel).toContain('repo');
    });

    it('should check if inside work tree', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const isWorkTree = await tg.revParse(repo, { isInsideWorkTree: true });
      expect(isWorkTree).toBe(true);
    });

    it('should check if bare repository', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const isBare = await tg.revParse(repo, { isBareRepository: true });
      expect(isBare).toBe(false);
    });

    it('should check if shallow repository', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const isShallow = await tg.revParse(repo, { isShallowRepository: true });
      expect(isShallow).toBe(false);
    });

    it('should list all branches', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      // Create another branch
      await tg.branchCreate(repo, 'feature');

      const branches = await tg.revParse(repo, { branches: true });
      expect(branches).toBeInstanceOf(Array);
      expect(branches.length).toBeGreaterThanOrEqual(1);
    });

    it('should get symbolic full name', async () => {
      const repoPath = join(tempDir, 'repo');
      await initRepo(git, repoPath, { initialBranch: 'main' });
      const repo = await tg.openRepo(git, repoPath);

      if ('workdir' in repo) {
        await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
        await tg.raw(repo, ['config', 'user.name', 'Test User']);
        await writeFile(join(repoPath, 'README.md'), '# Test');
        await tg.add(repo, 'README.md');
        await tg.commit(repo, { message: 'Initial commit' });

        const fullName = await tg.revParse(repo, 'HEAD', { symbolicFullName: true });
        expect(fullName).toBe('refs/heads/main');
      }
    });

    it('should verify a valid ref', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const sha = await tg.revParse(repo, 'HEAD', { verify: true });
      expect(sha).toMatch(SHA40_REGEX);
    });

    it('should get object format', async () => {
      const repoPath = join(tempDir, 'repo');
      const repo = await initRepoWithCommit(repoPath);

      const format = await tg.revParse(repo, { showObjectFormat: true });
      expect(format).toBe('sha1');
    });
  });
});
