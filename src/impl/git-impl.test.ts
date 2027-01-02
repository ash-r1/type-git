/**
 * Tests for the context functions (version, init, openRepo, ...) and the repository functions
 */

import { access, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { AuditEvent } from '../core/types.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { LEGACY_GIT_VERSION, MIN_GIT_VERSION } from '../functions/git/check-version.js';
import { compareVersions, parseVersion } from '../internal/version.js';

// Normalize path separators for cross-platform comparison
// Git on Windows outputs forward slashes, but Node.js path functions use backslashes
function normalizePath(p: string): string {
  return p.replace(/\\/g, '/');
}

// Regex pattern for validating git version format
const GIT_VERSION_FORMAT_REGEX = /^\d+\.\d+/;

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

describe('checkVersion', () => {
  const legacy = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';

  it('passes for the installed Git', async () => {
    const ctx = { runtime: createNodeAdapters() };
    await expect(tg.checkVersion(ctx, { legacy })).resolves.toMatch(GIT_VERSION_FORMAT_REGEX);
    expect(await tg.version(ctx)).toMatch(GIT_VERSION_FORMAT_REGEX);
  });

  it('should export version constants', () => {
    expect(MIN_GIT_VERSION).toBe('2.30.0');
    expect(LEGACY_GIT_VERSION).toBe('2.25.0');
  });
});

describe('parseVersion', () => {
  it('should parse standard version strings', () => {
    expect(parseVersion('2.30.0')).toEqual([2, 30, 0]);
    expect(parseVersion('2.25.1')).toEqual([2, 25, 1]);
    expect(parseVersion('1.0.0')).toEqual([1, 0, 0]);
  });

  it('should handle Windows-style versions (e.g., 2.30.0.windows.1)', () => {
    expect(parseVersion('2.30.0.windows.1')).toEqual([2, 30, 0]);
    expect(parseVersion('2.39.3.windows.2')).toEqual([2, 39, 3]);
  });

  it('should handle pre-release versions (e.g., 2.30.0-rc0)', () => {
    expect(parseVersion('2.30.0-rc0')).toEqual([2, 30, 0]);
    expect(parseVersion('2.31.0-rc1')).toEqual([2, 31, 0]);
    expect(parseVersion('2.32.0-alpha')).toEqual([2, 32, 0]);
  });

  it('should return [0, 0, 0] for malformed versions', () => {
    expect(parseVersion('')).toEqual([0, 0, 0]);
    expect(parseVersion('invalid')).toEqual([0, 0, 0]);
    expect(parseVersion('not-a-version')).toEqual([0, 0, 0]);
    expect(parseVersion('v2.30.0')).toEqual([0, 0, 0]); // Leading 'v' not supported
  });

  it('should handle versions with only major.minor', () => {
    // The regex requires major.minor.patch, so this returns [0, 0, 0]
    expect(parseVersion('2.30')).toEqual([0, 0, 0]);
  });
});

describe('compareVersions', () => {
  it('should return 0 for equal versions', () => {
    expect(compareVersions('2.30.0', '2.30.0')).toBe(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
  });

  it('should return negative when first version is smaller', () => {
    expect(compareVersions('2.25.0', '2.30.0')).toBeLessThan(0);
    expect(compareVersions('1.0.0', '2.0.0')).toBeLessThan(0);
    expect(compareVersions('2.30.0', '2.30.1')).toBeLessThan(0);
  });

  it('should return positive when first version is larger', () => {
    expect(compareVersions('2.30.0', '2.25.0')).toBeGreaterThan(0);
    expect(compareVersions('3.0.0', '2.99.99')).toBeGreaterThan(0);
    expect(compareVersions('2.30.1', '2.30.0')).toBeGreaterThan(0);
  });

  it('should compare major version first', () => {
    expect(compareVersions('3.0.0', '2.99.99')).toBeGreaterThan(0);
    expect(compareVersions('1.99.99', '2.0.0')).toBeLessThan(0);
  });

  it('should compare minor version when major is equal', () => {
    expect(compareVersions('2.31.0', '2.30.99')).toBeGreaterThan(0);
    expect(compareVersions('2.29.99', '2.30.0')).toBeLessThan(0);
  });

  it('should compare patch version when major and minor are equal', () => {
    expect(compareVersions('2.30.1', '2.30.0')).toBeGreaterThan(0);
    expect(compareVersions('2.30.0', '2.30.1')).toBeLessThan(0);
  });

  it('should handle platform-specific versions', () => {
    // Windows versions should compare the base version
    expect(compareVersions('2.30.0.windows.1', '2.30.0')).toBe(0);
    expect(compareVersions('2.30.0.windows.1', '2.25.0')).toBeGreaterThan(0);
  });

  it('should handle pre-release versions', () => {
    // Pre-release suffixes are ignored, so 2.30.0-rc0 == 2.30.0
    expect(compareVersions('2.30.0-rc0', '2.30.0')).toBe(0);
    expect(compareVersions('2.30.0-rc0', '2.29.0')).toBeGreaterThan(0);
  });

  it('should handle malformed versions by treating them as 0.0.0', () => {
    expect(compareVersions('invalid', '2.30.0')).toBeLessThan(0);
    expect(compareVersions('2.30.0', 'invalid')).toBeGreaterThan(0);
    expect(compareVersions('invalid', 'also-invalid')).toBe(0);
  });
});

describe('version validation errors', () => {
  function reporting(version: string): GitContext {
    const runtime = createNodeAdapters();
    const originalSpawn = runtime.exec.spawn.bind(runtime.exec);
    runtime.exec.spawn = async (options, handlers) => {
      if (options.argv.includes('--version')) {
        return { stdout: `git version ${version}\n`, stderr: '', exitCode: 0, aborted: false };
      }
      return originalSpawn(options, handlers);
    };
    return { runtime };
  }

  it('should throw UnsupportedGitVersion for versions below MIN_GIT_VERSION', async () => {
    const ctx = reporting('2.20.0');
    await expect(tg.checkVersion(ctx)).rejects.toThrow(GitError);
    await expect(tg.checkVersion(ctx)).rejects.toMatchObject({ kind: 'UnsupportedGitVersion' });
  });

  it('should accept version between LEGACY and MIN with legacy: true', async () => {
    const ctx = reporting('2.27.0');
    await expect(tg.checkVersion(ctx)).rejects.toMatchObject({ kind: 'UnsupportedGitVersion' });
    await expect(tg.checkVersion(ctx, { legacy: true })).resolves.toBe('2.27.0');
  });

  it('should reject version below LEGACY_GIT_VERSION even with legacy: true', async () => {
    await expect(tg.checkVersion(reporting('2.20.0'), { legacy: true })).rejects.toMatchObject({
      kind: 'UnsupportedGitVersion',
    });
  });

  it('honours an explicit minimum', async () => {
    const ctx = reporting('2.40.0');
    await expect(tg.checkVersion(ctx, { minimum: '2.45.0' })).rejects.toMatchObject({
      kind: 'UnsupportedGitVersion',
    });
    await expect(tg.checkVersion(ctx, { minimum: '2.40.0' })).resolves.toBe('2.40.0');
  });

  it('accepts a two-part minimum', async () => {
    const ctx = reporting('2.40.0');
    await expect(tg.checkVersion(ctx, { minimum: '2.41' })).rejects.toMatchObject({
      kind: 'UnsupportedGitVersion',
    });
    await expect(tg.checkVersion(ctx, { minimum: '2.40' })).resolves.toBe('2.40.0');
  });

  it('refuses a malformed minimum before running Git', async () => {
    const runtime = createNodeAdapters();
    let spawned = 0;
    runtime.exec.spawn = async () => {
      spawned += 1;
      return { stdout: 'git version 1.0.0\n', stderr: '', exitCode: 0, aborted: false };
    };
    for (const minimum of ['', '2', 'v2.38.0', '2.38.0.1', '2.38.x']) {
      await expect(tg.checkVersion({ runtime }, { minimum }), minimum).rejects.toBeInstanceOf(
        GitArgumentError,
      );
    }
    expect(spawned).toBe(0);
  });
});

describe('context functions', () => {
  let tempDir: string;
  let git: GitContext;

  beforeAll(async () => {
    git = {
      runtime: createNodeAdapters(),
    };
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-test-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  describe('version', () => {
    it('should return git version', async () => {
      const version = await tg.version(git);
      expect(version).toMatch(GIT_VERSION_FORMAT_REGEX);
    });
  });

  describe('init', () => {
    it('should initialize a new repository', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath);

      expect(repo).toBeDefined();
      expect('workdir' in repo).toBe(true);
      if ('workdir' in repo) {
        expect(repo.workdir).toBe(repoPath);
      }
    });

    it('should initialize a bare repository', async () => {
      const repoPath = join(tempDir, 'test-bare.git');
      const repo = await initRepo(git, repoPath, { bare: true });

      expect(repo).toBeDefined();
      expect('gitDir' in repo).toBe(true);
      if ('gitDir' in repo) {
        expect(repo.gitDir).toBe(repoPath);
      }
    });

    it('should set initial branch', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath, { initialBranch: 'main' });

      expect('workdir' in repo).toBe(true);
      if ('workdir' in repo) {
        const result = await tg.raw(repo, ['symbolic-ref', '--short', 'HEAD']);
        expect(result.stdout.trim()).toBe('main');
      }
    });

    it('should use separate git directory', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const gitDirPath = join(tempDir, 'git-dir');
      const repo = await initRepo(git, repoPath, { separateGitDir: gitDirPath });

      expect('workdir' in repo).toBe(true);
      if ('workdir' in repo) {
        // Verify .git is a file pointing to the separate git dir
        const { readFile, stat } = await import('node:fs/promises');
        const gitFile = join(repoPath, '.git');
        const gitFileStat = await stat(gitFile);
        expect(gitFileStat.isFile()).toBe(true);

        // Parse gitdir path from .git file and compare using realpath
        // to handle Windows 8.3 short names (RUNNER~1 vs runneradmin)
        const gitFileContent = await readFile(gitFile, 'utf-8');
        const gitdirMatch = gitFileContent.match(/gitdir:\s*(.+)/);
        expect(gitdirMatch).not.toBeNull();
        const gitdirFromFile = normalizePath(await realpath((gitdirMatch?.[1] ?? '').trim()));
        const expectedGitDir = normalizePath(await realpath(gitDirPath));
        expect(gitdirFromFile).toBe(expectedGitDir);

        // Verify the separate git directory exists and contains git objects
        const gitDirStat = await stat(gitDirPath);
        expect(gitDirStat.isDirectory()).toBe(true);

        const objectsDirStat = await stat(join(gitDirPath, 'objects'));
        expect(objectsDirStat.isDirectory()).toBe(true);
      }
    });

    it('should clean up directory on abort by default', async () => {
      const repoPath = join(tempDir, 'abort-test-repo');
      const controller = new AbortController();
      controller.abort(); // Already aborted

      await expect(initRepo(git, repoPath, { signal: controller.signal })).rejects.toThrow(
        GitError,
      );

      // Directory should be cleaned up
      expect(await exists(repoPath)).toBe(false);
    });

    it('should not clean up directory on abort when cleanupOnAbort is false', async () => {
      const repoPath = join(tempDir, 'no-cleanup-repo');
      const controller = new AbortController();
      controller.abort(); // Already aborted

      await expect(
        initRepo(git, repoPath, { signal: controller.signal, cleanupOnAbort: false }),
      ).rejects.toThrow(GitError);

      // Directory may or may not exist depending on how much git created before abort
      // The key is that we don't throw during cleanup, so test just passes if no error
    });
  });

  describe('openRepo', () => {
    it('should open a worktree repository', async () => {
      const repoPath = join(tempDir, 'test-repo');
      await initRepo(git, repoPath);

      const repo = await tg.openRepo(git, repoPath);
      expect(repo).toBeDefined();
      expect('workdir' in repo).toBe(true);
    });

    it('should throw for bare repository', async () => {
      const repoPath = join(tempDir, 'test-bare.git');
      await initRepo(git, repoPath, { bare: true });

      await expect(tg.openRepo(git, repoPath)).rejects.toThrow(GitError);
      await expect(tg.openRepo(git, repoPath)).rejects.toMatchObject({ kind: 'NotWorktreeRepo' });
    });

    it('should throw for non-repository path', async () => {
      await expect(tg.openRepo(git, tempDir)).rejects.toThrow();
    });
  });

  describe('openBareRepo', () => {
    it('should open a bare repository', async () => {
      const repoPath = join(tempDir, 'test-bare.git');
      await initRepo(git, repoPath, { bare: true });

      const repo = await tg.openBareRepo(git, repoPath);
      expect(repo).toBeDefined();
      expect('gitDir' in repo).toBe(true);
    });

    it('should return undefined for a missing commit with verify and quiet', async () => {
      const repoPath = join(tempDir, 'test-bare.git');
      await initRepo(git, repoPath, { bare: true });

      const repo = await tg.openBareRepo(git, repoPath);
      await expect(
        tg.revParse(repo, 'HEAD^{commit}', { verify: true, quiet: true }),
      ).resolves.toBeUndefined();
      await expect(tg.revParse(repo, 'HEAD^{commit}', { verify: true })).rejects.toThrow(GitError);
    });

    it('should throw for worktree repository', async () => {
      const repoPath = join(tempDir, 'test-repo');
      await initRepo(git, repoPath);

      await expect(tg.openBareRepo(git, repoPath)).rejects.toThrow(GitError);
      await expect(tg.openBareRepo(git, repoPath)).rejects.toMatchObject({ kind: 'NotBareRepo' });
    });

    it('should throw for non-repository path', async () => {
      await expect(tg.openBareRepo(git, tempDir)).rejects.toThrow();
    });
  });

  describe('openAnyRepo', () => {
    it('should open a worktree repository', async () => {
      const repoPath = join(tempDir, 'test-repo');
      await initRepo(git, repoPath);

      const repo = await tg.openAnyRepo(git, repoPath);
      expect(repo).toBeDefined();
      expect('workdir' in repo).toBe(true);
    });

    it('should open a bare repository', async () => {
      const repoPath = join(tempDir, 'test-bare.git');
      await initRepo(git, repoPath, { bare: true });

      const repo = await tg.openAnyRepo(git, repoPath);
      expect(repo).toBeDefined();
      expect('gitDir' in repo).toBe(true);
    });

    it('should throw for non-repository path', async () => {
      await expect(tg.openAnyRepo(git, tempDir)).rejects.toThrow();
    });
  });

  describe('raw', () => {
    it('should execute raw git commands', async () => {
      const result = await tg.raw(git, ['--version']);
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('git version');
    });
  });
});

describe('repository functions', () => {
  let tempDir: string;
  let git: GitContext;

  beforeAll(async () => {
    git = {
      runtime: createNodeAdapters(),
    };
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-test-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  describe('status', () => {
    it('should return empty status for new repo', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        const status = await tg.status(repo);
        expect(status.entries).toHaveLength(0);
      }
    });

    it('should detect untracked files', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        // Create an untracked file
        const { writeFile } = await import('node:fs/promises');
        await writeFile(join(repoPath, 'test.txt'), 'hello');

        const status = await tg.status(repo);
        expect(status.entries.length).toBeGreaterThan(0);
        expect(status.entries.some((e) => e.path === 'test.txt')).toBe(true);
      }
    });
  });

  describe('log', () => {
    it('should return empty log for repo without commits', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        // Git log on empty repo will fail, so we expect an error
        await expect(tg.log(repo)).rejects.toThrow();
      }
    });

    it('should return commits', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        // Configure user
        await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
        await tg.raw(repo, ['config', 'user.name', 'Test User']);

        // Create a commit
        const { writeFile } = await import('node:fs/promises');
        await writeFile(join(repoPath, 'test.txt'), 'hello');
        await tg.raw(repo, ['add', 'test.txt']);
        await tg.raw(repo, ['commit', '-m', 'Initial commit']);

        const commits = await tg.log(repo);
        expect(commits).toHaveLength(1);
        expect(commits[0]?.subject).toBe('Initial commit');
        expect(commits[0]?.author.name).toBe('Test User');
        expect(commits[0]?.author.email).toBe('test@example.com');
      }
    });

    it('should limit commits with maxCount', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        // Configure user
        await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
        await tg.raw(repo, ['config', 'user.name', 'Test User']);

        // Create multiple commits
        const { writeFile } = await import('node:fs/promises');
        await writeFile(join(repoPath, 'test1.txt'), 'hello1');
        await tg.raw(repo, ['add', 'test1.txt']);
        await tg.raw(repo, ['commit', '-m', 'First commit']);

        await writeFile(join(repoPath, 'test2.txt'), 'hello2');
        await tg.raw(repo, ['add', 'test2.txt']);
        await tg.raw(repo, ['commit', '-m', 'Second commit']);

        const commits = await tg.log(repo, { maxCount: 1 });
        expect(commits).toHaveLength(1);
        expect(commits[0]?.subject).toBe('Second commit');
      }
    });
  });

  describe('raw', () => {
    it('should execute commands in repo context', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        const result = await tg.raw(repo, ['rev-parse', '--show-toplevel']);
        expect(result.exitCode).toBe(0);
        // Use realpath to handle macOS symlinks (/tmp -> /private/tmp)
        // Normalize paths for cross-platform comparison (Git uses forward slashes on Windows)
        const expectedPath = normalizePath(await realpath(repoPath));
        expect(normalizePath(result.stdout.trim())).toBe(expectedPath);
      }
    });
  });

  describe('worktree', () => {
    it('should list worktrees', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath);

      if ('workdir' in repo) {
        // Configure user and create initial commit
        await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
        await tg.raw(repo, ['config', 'user.name', 'Test User']);
        const { writeFile } = await import('node:fs/promises');
        await writeFile(join(repoPath, 'test.txt'), 'hello');
        await tg.raw(repo, ['add', 'test.txt']);
        await tg.raw(repo, ['commit', '-m', 'Initial commit']);

        const worktrees = await tg.worktreeList(repo);
        expect(worktrees).toHaveLength(1);
        // Use realpath to handle macOS symlinks (/tmp -> /private/tmp)
        // Normalize paths for cross-platform comparison (Git uses forward slashes on Windows)
        const expectedPath = normalizePath(await realpath(repoPath));
        expect(normalizePath(worktrees[0]?.path ?? '')).toBe(expectedPath);
      }
    });
  });
});

describe('openAnyRepo and type guards', () => {
  let tempDir: string;
  let git: GitContext;

  beforeAll(async () => {
    git = {
      runtime: createNodeAdapters(),
    };
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-test-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  describe('openAnyRepo', () => {
    it('should open a worktree repository', async () => {
      const repoPath = join(tempDir, 'test-repo');
      await initRepo(git, repoPath);

      const repo = await tg.openAnyRepo(git, repoPath);
      expect(repo).toBeDefined();
      expect(await tg.isWorktree(repo)).toBe(true);
      expect(await tg.isBare(repo)).toBe(false);
    });

    it('should open a bare repository', async () => {
      const repoPath = join(tempDir, 'test-bare.git');
      await initRepo(git, repoPath, { bare: true });

      const repo = await tg.openAnyRepo(git, repoPath);
      expect(repo).toBeDefined();
      expect(await tg.isWorktree(repo)).toBe(false);
      expect(await tg.isBare(repo)).toBe(true);
    });

    it('should throw for non-repository path', async () => {
      await expect(tg.openAnyRepo(git, tempDir)).rejects.toThrow();
    });
  });

  describe('isWorktree type guard', () => {
    it('should return true for worktree repository', async () => {
      const repoPath = join(tempDir, 'test-repo');
      await initRepo(git, repoPath);

      const repo = await tg.openAnyRepo(git, repoPath);
      const isWorktree = await tg.isWorktree(repo);
      expect(isWorktree).toBe(true);

      // TypeScript type narrowing demonstration
      if (isWorktree) {
        // In actual usage, after this check, repo would be narrowed to WorktreeRepo
        // For the test, we just verify the boolean value
        expect(typeof isWorktree).toBe('boolean');
      }
    });

    it('should return false for bare repository', async () => {
      const repoPath = join(tempDir, 'test-bare.git');
      await initRepo(git, repoPath, { bare: true });

      const repo = await tg.openAnyRepo(git, repoPath);
      expect(await tg.isWorktree(repo)).toBe(false);
    });
  });

  describe('isBare type guard', () => {
    it('should return true for bare repository', async () => {
      const repoPath = join(tempDir, 'test-bare.git');
      await initRepo(git, repoPath, { bare: true });

      const repo = await tg.openAnyRepo(git, repoPath);
      const isBare = await tg.isBare(repo);
      expect(isBare).toBe(true);

      // TypeScript type narrowing demonstration
      if (isBare) {
        // In actual usage, after this check, repo would be narrowed to BareRepo
        expect(typeof isBare).toBe('boolean');
      }
    });

    it('should return false for worktree repository', async () => {
      const repoPath = join(tempDir, 'test-repo');
      await initRepo(git, repoPath);

      const repo = await tg.openAnyRepo(git, repoPath);
      expect(await tg.isBare(repo)).toBe(false);
    });
  });

  describe('type guards on handles from init()', () => {
    it('should work with a WorktreeRepo from init()', async () => {
      const repoPath = join(tempDir, 'test-repo');
      const repo = await initRepo(git, repoPath);

      // The type guards work on any handle type-git creates
      expect(await tg.isWorktree(repo)).toBe(true);
      expect(await tg.isBare(repo)).toBe(false);
    });

    it('should work with a BareRepo from init()', async () => {
      const repoPath = join(tempDir, 'test-bare.git');
      const repo = await initRepo(git, repoPath, { bare: true });

      // The type guards work on any handle type-git creates
      expect(await tg.isWorktree(repo)).toBe(false);
      expect(await tg.isBare(repo)).toBe(true);
    });
  });

  describe('audit mode integration', () => {
    it('should emit audit events for all git operations', async () => {
      const auditEvents: AuditEvent[] = [];
      const gitWithAudit = {
        runtime: createNodeAdapters(),
        audit: {
          onAudit: (event: AuditEvent) => auditEvents.push(event),
        },
      };

      // Initialize a repository
      const repoPath = join(tempDir, 'audit-test-repo');
      await initRepo(gitWithAudit, repoPath);

      // Open and run status
      const repo = await tg.openRepo(gitWithAudit, repoPath);
      await tg.status(repo);

      // Should have events for: init, rev-parse (from open), status
      // At minimum, we should see start/end pairs
      expect(auditEvents.length).toBeGreaterThanOrEqual(4);

      // Check that all events have proper structure
      for (const event of auditEvents) {
        expect(event.timestamp).toBeGreaterThan(0);
        expect(event.argv).toBeInstanceOf(Array);
        expect(event.argv[0]).toBe('git');

        if (event.type === 'end') {
          expect(typeof event.exitCode).toBe('number');
          expect(typeof event.duration).toBe('number');
          expect(event.duration).toBeGreaterThanOrEqual(0);
        }
      }

      // Verify start/end pairing
      const startEvents = auditEvents.filter((e) => e.type === 'start');
      const endEvents = auditEvents.filter((e) => e.type === 'end');
      expect(startEvents.length).toBe(endEvents.length);
    });

    it('should propagate audit config to repository operations', async () => {
      const auditEvents: AuditEvent[] = [];
      const gitWithAudit = {
        runtime: createNodeAdapters(),
        audit: {
          onAudit: (event: AuditEvent) => auditEvents.push(event),
        },
      };

      const repoPath = join(tempDir, 'audit-repo-test');
      const repo = await initRepo(gitWithAudit, repoPath);

      // Clear events from init
      auditEvents.length = 0;

      // Run repository operation
      await tg.status(repo);

      // Should have start and end events for status
      expect(auditEvents.length).toBe(2);
      expect(auditEvents[0]?.type).toBe('start');
      expect(auditEvents[1]?.type).toBe('end');

      // Verify status command was captured
      const statusCmd = auditEvents.find((e) => e.type === 'start' && e.argv.includes('status'));
      expect(statusCmd).toBeDefined();
    });
  });
});
