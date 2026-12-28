/**
 * Bun Smoke Tests
 *
 * Tests basic functionality of BunExecAdapter, BunFsAdapter, and High-level API.
 * Run with: bun test test/bun/smoke.test.ts
 */

import * as tg from '../support/api.js';
import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BunExecAdapter } from '../../src/adapters/bun/exec.js';
import { BunFsAdapter } from '../../src/adapters/bun/fs.js';
import { createBunAdapters, createContext } from '../../src/adapters/bun/index.js';

/**
 * Whether to use legacy Git version mode.
 * Set TYPE_GIT_USE_LEGACY_VERSION=true for testing with Git 2.25.x
 */
const USE_LEGACY_VERSION = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';

/**
 * On Windows, start Windows PowerShell once. Git for Windows' `sleep` holds the pipes until the
 * adapter's PowerShell ends it after a kill, and PowerShell's first start on a fresh machine can
 * take seconds.
 */
function warmWindowsPowerShell(): void {
  if (process.platform === 'win32') {
    const systemRoot = process.env.SystemRoot ?? 'C:\\Windows';
    Bun.spawnSync([
      join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      '-NoProfile',
      '-Command',
      '$null = Get-CimInstance -ClassName Win32_Process -Property ProcessId',
    ]);
  }
}

describe('BunExecAdapter', () => {
  const adapter = new BunExecAdapter();

  test('writes stdin and closes it in both execution modes', async () => {
    for (const stdin of ['', '日本語\n'.repeat(100000)]) {
      for (const streaming of [false, true]) {
        const options = { argv: ['cat'], stdin };
        const result = streaming
          ? await adapter.spawnStreaming(options).wait()
          : await adapter.spawn(options);
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toBe(stdin);
      }
    }
  });

  test('handles early stdin closure in both execution modes', async () => {
    for (const streaming of [false, true]) {
      const options = { argv: ['sh', '-c', 'exit 1'], stdin: 'x'.repeat(1024 * 1024) };
      const result = streaming
        ? await adapter.spawnStreaming(options).wait()
        : await adapter.spawn(options);
      expect(result.exitCode).toBe(1);
    }
  });

  describe('getCapabilities', () => {
    test('returns correct capabilities', () => {
      const caps = adapter.getCapabilities();

      expect(caps.runtime).toBe('bun');
      expect(caps.canSpawnProcess).toBe(true);
      expect(caps.canReadEnv).toBe(true);
      expect(caps.canWriteTemp).toBe(true);
      expect(caps.supportsAbortSignal).toBe(true);
      expect(caps.supportsKillSignal).toBe(true);
    });
  });

  describe('spawn', () => {
    test('executes simple command', async () => {
      const result = await adapter.spawn({
        argv: ['echo', 'hello'],
      });

      expect(result.stdout.trim()).toBe('hello');
      expect(result.exitCode).toBe(0);
      expect(result.aborted).toBe(false);
    });

    test('captures stderr', async () => {
      const result = await adapter.spawn({
        argv: ['sh', '-c', 'echo error >&2'],
      });

      expect(result.stderr.trim()).toBe('error');
      expect(result.exitCode).toBe(0);
    });

    test('handles non-zero exit code', async () => {
      const result = await adapter.spawn({
        argv: ['sh', '-c', 'exit 42'],
      });

      expect(result.exitCode).toBe(42);
    });

    test('respects environment variables', async () => {
      const result = await adapter.spawn({
        argv: ['sh', '-c', 'echo $TEST_VAR'],
        env: { TEST_VAR: 'test_value' },
      });

      expect(result.stdout.trim()).toBe('test_value');
    });

    test('does not leak the parent environment when inheritEnv is false', async () => {
      // Use a test-specific var name to avoid races with concurrently running tests.
      process.env.TYPE_GIT_SMOKE_NOLEAK = 'leaked';
      try {
        const result = await adapter.spawn({
          // Provide PATH so `sh` can still be located, but nothing else.
          argv: ['sh', '-c', 'echo "${TYPE_GIT_SMOKE_NOLEAK:-undefined}"'],
          env: { PATH: process.env.PATH ?? '' },
          inheritEnv: false,
        });

        expect(result.stdout.trim()).toBe('undefined');
      } finally {
        delete process.env.TYPE_GIT_SMOKE_NOLEAK;
      }
    });

    test('inherits the parent environment by default', async () => {
      // Use a test-specific var name to avoid races with concurrently running tests.
      process.env.TYPE_GIT_SMOKE_INHERIT = 'inherited';
      try {
        const result = await adapter.spawn({
          argv: ['sh', '-c', 'echo "${TYPE_GIT_SMOKE_INHERIT:-undefined}"'],
          env: { OTHER: 'x' },
        });

        expect(result.stdout.trim()).toBe('inherited');
      } finally {
        delete process.env.TYPE_GIT_SMOKE_INHERIT;
      }
    });

    test('handles abort signal', async () => {
      const controller = new AbortController();

      const resultPromise = adapter.spawn({
        argv: ['sleep', '10'],
        signal: controller.signal,
      });

      // Abort after a short delay
      setTimeout(() => controller.abort(), 100);

      const result = await resultPromise;
      expect(result.aborted).toBe(true);
    });

    test('reports exit code -1 for a process stopped by a signal', async () => {
      const result = await adapter.spawn({ argv: ['sh', '-c', 'kill -TERM $$'] });
      if (process.platform === 'win32') {
        // Windows has no signals: Git for Windows' sh ends itself with an exit code instead.
        expect(result.signal).toBeUndefined();
        expect(result.exitCode).not.toBe(0);
      } else {
        expect(result.signal).toBe('SIGTERM');
        expect(result.exitCode).toBe(-1);
      }
    });

    test('kills with killSignal on abort', async () => {
      const controller = new AbortController();
      const resultPromise = adapter.spawn({
        argv: ['sleep', '10'],
        signal: controller.signal,
        killSignal: 'SIGKILL',
      });
      setTimeout(() => controller.abort(), 100);
      const result = await resultPromise;
      expect(result.aborted).toBe(true);
      expect(result.signal).toBe('SIGKILL');
    });

    test('resolves an abort although a descendant keeps the output open', async () => {
      const controller = new AbortController();
      const started = Date.now();
      setTimeout(() => controller.abort(), 100);
      const result = await adapter.spawn({
        argv: ['sh', '-c', 'sleep 3 & wait'],
        signal: controller.signal,
      });
      expect(result.aborted).toBe(true);
      expect(Date.now() - started).toBeLessThan(2000);
    });

    // Git's remote helper outlives a signal to Git; the adapter stops it with Git.
    test.skipIf(process.platform === 'win32')(
      'stops the descendants in the process group on abort',
      async () => {
        const isRunning = (pid: number): boolean => {
          const ps = Bun.spawnSync(['ps', '-o', 'stat=', '-p', String(pid)]);
          const state = ps.stdout.toString().trim();
          return state !== '' && !state.startsWith('Z');
        };
        const controller = new AbortController();
        let pid = 0;
        const result = await adapter.spawn(
          { argv: ['sh', '-c', 'sleep 30 & echo $!; wait'], signal: controller.signal },
          {
            onStdout: (chunk) => {
              pid = Number.parseInt(chunk, 10);
              controller.abort();
            },
          },
        );
        expect(result.aborted).toBe(true);
        expect(pid).toBeGreaterThan(0);
        const deadline = Date.now() + 2000;
        while (isRunning(pid) && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        const running = isRunning(pid);
        if (running) {
          process.kill(pid, 'SIGKILL');
        }
        expect(running).toBe(false);
      },
    );

    test('resolves an abort that comes after the process exited with a descendant running', async () => {
      const controller = new AbortController();
      const started = Date.now();
      setTimeout(() => controller.abort(), 300);
      const result = await adapter.spawn({
        argv: ['sh', '-c', 'echo done; sleep 3 &'],
        signal: controller.signal,
      });
      expect(result.aborted).toBe(true);
      // The output is given up with the wait.
      expect(result.stdout).toBe('');
      expect(Date.now() - started).toBeLessThan(2000);
    });

    test('does not report output that arrives after an aborted call has settled', async () => {
      for (const binary of [false, true]) {
        const chunks: string[] = [];
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 100);
        const options = {
          argv: ['sh', '-c', '(sleep 0.5; echo late >&2; echo late) & wait'],
          signal: controller.signal,
        };
        const handlers = {
          onStdout: (text: string) => chunks.push(text),
          onStderr: (text: string) => chunks.push(text),
        };
        const result = binary
          ? await adapter.spawnBytes(options, handlers)
          : await adapter.spawn(options, handlers);
        expect(result.aborted).toBe(true);
        await new Promise((resolve) => setTimeout(resolve, 800));
        expect(chunks).toEqual([]);
      }
    });

    test('accepts a boolean windowsHide and refuses other values', async () => {
      const hidden = new BunExecAdapter({ windowsHide: true });
      const result = await hidden.spawn({ argv: ['git', '--version'] });
      expect(result.exitCode).toBe(0);
      expect(() => new BunExecAdapter({ windowsHide: 'yes' as unknown as boolean })).toThrow(
        TypeError,
      );
    });

    test('handles already aborted signal', async () => {
      const controller = new AbortController();
      controller.abort();

      for (const binary of [false, true]) {
        const options = {
          argv: ['type-git-must-not-start-this-command'],
          signal: controller.signal,
        };
        const result = binary
          ? await adapter.spawnBytes(options)
          : await adapter.spawn(options);
        expect(result.aborted).toBe(true);
        expect(result.signal).toBeUndefined();
        expect(Object.hasOwn(result, 'signal')).toBe(false);
      }
    });

    test('calls stream handlers', async () => {
      const stdoutChunks: string[] = [];
      const stderrChunks: string[] = [];

      const result = await adapter.spawn(
        {
          argv: ['sh', '-c', 'echo out; echo err >&2'],
        },
        {
          onStdout: (chunk) => stdoutChunks.push(chunk),
          onStderr: (chunk) => stderrChunks.push(chunk),
        },
      );

      expect(stdoutChunks.join('').trim()).toBe('out');
      expect(stderrChunks.join('').trim()).toBe('err');
      expect(result.exitCode).toBe(0);
    });
  });

  describe('spawnStreaming', () => {
    test('provides async iterables for stdout', async () => {
      const handle = adapter.spawnStreaming({
        argv: ['sh', '-c', 'echo line1; echo line2'],
      });

      const lines: string[] = [];
      for await (const line of handle.stdout) {
        lines.push(line);
      }

      const result = await handle.wait();

      expect(lines).toEqual(['line1', 'line2']);
      expect(result.exitCode).toBe(0);
    });

    test('stops the process when the caller stops reading stdout', async () => {
      const handle = adapter.spawnStreaming({
        // Bounded, so that a writer that is not stopped fails the test instead of hanging it. Perl
        // exits on a write error (a shell loop ignores it and runs on), as Git does.
        argv: ['perl', '-e', 'print "line\\n" for 1 .. 1_000_000'],
      });
      let count = 0;
      for await (const _line of handle.stdout) {
        if (++count === 3) {
          break;
        }
      }
      // As in Node: the closed pipe stops the writer, instead of the output being collected forever.
      const result = await handle.wait();
      if (process.platform === 'darwin' || process.platform === 'win32') {
        // Bun on macOS starts its children with SIGPIPE blocked, and Windows has no signals: the
        // writer gets EPIPE instead and exits on it (Git with exit code 141 on macOS).
        expect(result.exitCode).not.toBe(0);
      } else {
        expect(result.signal).toBe('SIGPIPE');
        expect(result.exitCode).toBe(-1);
      }
    });

    test('returns at once when the caller stops reading stderr', async () => {
      warmWindowsPowerShell();
      const handle = adapter.spawnStreaming({
        argv: ['sh', '-c', 'echo err >&2; sleep 5'],
      });
      const started = Date.now();
      for await (const _line of handle.stderr) {
        break;
      }
      handle.kill('SIGKILL');
      const result = await handle.wait();
      expect(result.signal).toBe('SIGKILL');
      expect(Date.now() - started < 3000).toBe(true);
    });

    test('can kill process', async () => {
      const handle = adapter.spawnStreaming({
        argv: ['sleep', '10'],
      });

      handle.kill();
      const result = await handle.wait();

      expect(result.signal).toBeDefined();
    });
  });
});

describe('BunFsAdapter', () => {
  const adapter = new BunFsAdapter();
  let tempFile: string;

  beforeAll(async () => {
    tempFile = await adapter.createTempFile('bun-test-');
  });

  afterAll(async () => {
    if (tempFile) {
      await adapter.deleteFile(tempFile);
    }
  });

  describe('createTempFile', () => {
    test('creates a temporary file', async () => {
      expect(tempFile).toContain('bun-test-');
      expect(await adapter.exists(tempFile)).toBe(true);
    });
  });

  describe('writeFile/readFile', () => {
    test('writes and reads file content', async () => {
      await adapter.writeFile(tempFile, 'test content');
      const content = await adapter.readFile(tempFile);

      expect(content).toBe('test content');
    });
  });

  describe('exists', () => {
    test('returns true for existing file', async () => {
      expect(await adapter.exists(tempFile)).toBe(true);
    });

    test('returns false for non-existing file', async () => {
      expect(await adapter.exists('/nonexistent/path/file.txt')).toBe(false);
    });

    test('returns true for an existing directory', async () => {
      const dir = await adapter.createTempDirectory('bun-exists-');
      try {
        expect(await adapter.exists(dir)).toBe(true);
      } finally {
        await adapter.deleteDirectory(dir);
      }
    });
  });

  describe('deleteFile', () => {
    test('deletes file', async () => {
      const toDelete = await adapter.createTempFile('delete-test-');
      expect(await adapter.exists(toDelete)).toBe(true);

      await adapter.deleteFile(toDelete);
      expect(await adapter.exists(toDelete)).toBe(false);
    });

    test('handles non-existing file gracefully', async () => {
      // Should not throw
      await adapter.deleteFile('/nonexistent/path/file.txt');
    });
  });

  describe('tailStreaming', () => {
    test('streams new lines from file', async () => {
      const testFile = await adapter.createTempFile('tail-test-');
      const controller = new AbortController();
      let handle: ReturnType<typeof adapter.tailStreaming> | undefined;

      try {
        handle = adapter.tailStreaming(testFile, {
          signal: controller.signal,
          pollInterval: 50,
        });

        // Write some lines
        await adapter.writeFile(testFile, 'line1\nline2\n');

        // Read lines
        const lines: string[] = [];

        for await (const line of handle.lines) {
          lines.push(line);
          if (lines.length >= 2) {
            break;
          }
        }

        expect(lines).toEqual(['line1', 'line2']);
      } finally {
        // Ensure we stop the handle before aborting to clean up timers
        handle?.stop();
        controller.abort();
        // Give time for cleanup
        await Bun.sleep(100);
        await adapter.deleteFile(testFile);
      }
    });
  });
});

describe('Integration', () => {
  test('can run git --version', async () => {
    const adapter = new BunExecAdapter();
    const result = await adapter.spawn({
      argv: ['git', '--version'],
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('git version');
  });
});

describe('High-level API with Bun', () => {
  let tempDir: string;
  let git: tg.GitContext;

  beforeAll(async () => {
    git = { runtime: createBunAdapters() };
    await tg.checkVersion(git, { legacy: USE_LEGACY_VERSION });
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'bun-git-test-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  test('can init a repository', async () => {
    const repoPath = join(tempDir, 'repo');
    const repo = await tg.init(git, repoPath);

    expect('workdir' in repo).toBe(true);
    if ('workdir' in repo) {
      expect(repo.workdir).toBe(repoPath);
    }
  });

  test('can add and commit files', async () => {
    const repoPath = join(tempDir, 'repo');
    const repo = await tg.init(git, repoPath);

    if ('workdir' in repo) {
      // Configure git user
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);

      // Create and add a file
      await writeFile(join(repoPath, 'test.txt'), 'hello bun');
      await tg.add(repo, 'test.txt');

      // Check status
      const status = await tg.status(repo);
      expect(status.entries.some((e) => e.path === 'test.txt' && e.index === 'A')).toBe(true);

      // Commit
      const result = await tg.commitEx(repo, { message: 'Initial commit' });
      expect(result.hash).toBeDefined();
      expect(result.hash.length).toBeGreaterThan(0);
    }
  });

  test('can create and list branches', async () => {
    const repoPath = join(tempDir, 'repo');
    const repo = await tg.init(git, repoPath, { initialBranch: 'main' });

    if ('workdir' in repo) {
      // Create initial commit
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);
      await writeFile(join(repoPath, 'README.md'), '# Test');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Initial commit' });

      // Create a new branch
      await tg.branchCreate(repo, 'feature');

      // List branches
      const branches = await tg.branchList(repo);
      expect(branches.some((b) => b.name === 'main')).toBe(true);
      expect(branches.some((b) => b.name === 'feature')).toBe(true);

      // Get current branch
      const current = await tg.branchCurrent(repo);
      expect(current).toBe('main');
    }
  });

  test('can checkout branches', async () => {
    const repoPath = join(tempDir, 'repo');
    const repo = await tg.init(git, repoPath, { initialBranch: 'main' });

    if ('workdir' in repo) {
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);
      await writeFile(join(repoPath, 'README.md'), '# Test');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Initial commit' });

      // Create and checkout a new branch
      await tg.checkout(repo, 'feature', { createBranch: true });

      const current = await tg.branchCurrent(repo);
      expect(current).toBe('feature');
    }
  });

  test('can use stash operations', async () => {
    const repoPath = join(tempDir, 'repo');
    const repo = await tg.init(git, repoPath);

    if ('workdir' in repo) {
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);
      await writeFile(join(repoPath, 'README.md'), '# Test');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Initial commit' });

      // Modify file
      await writeFile(join(repoPath, 'README.md'), '# Modified');

      // Stash changes
      await tg.stashPush(repo, { message: 'WIP' });

      // List stash
      const stashList = await tg.stashList(repo);
      expect(stashList.length).toBe(1);
      expect(stashList[0]?.message).toContain('WIP');

      // Pop stash
      await tg.stashPop(repo);
      const stashListAfter = await tg.stashList(repo);
      expect(stashListAfter.length).toBe(0);
    }
  });

  test('can create and list tags', async () => {
    const repoPath = join(tempDir, 'repo');
    const repo = await tg.init(git, repoPath);

    if ('workdir' in repo) {
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);
      await writeFile(join(repoPath, 'README.md'), '# Test');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Initial commit' });

      // Create tag
      await tg.tagCreate(repo, 'v1.0.0', { message: 'Release 1.0.0' });

      // List tags
      const tags = await tg.tagList(repo);
      expect(tags).toContain('v1.0.0');
    }
  });
});

import { checkRepositoryContract } from '../contracts/repository.js';

test('shared repository contracts through the Bun entrypoint', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'type-git-bun-contracts-'));
  try {
    const git = createContext({ home: directory, companionBinaries: { gitk: 'git' } });
    await tg.checkVersion(git, { legacy: USE_LEGACY_VERSION });
    await checkRepositoryContract(git, directory, (path, value) => writeFile(path, value));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

import { checkWorkflowContract } from '../contracts/workflow.js';

test('shared workflow contracts through the Bun entrypoint', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'type-git-bun-workflow-'));
  try {
    const git = createContext({ home: directory });
    await tg.checkVersion(git, { legacy: USE_LEGACY_VERSION });
    await checkWorkflowContract(git, directory, {
      write: (path, value) => writeFile(path, value),
      read: (path) => readFile(path, 'utf8'),
    });
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 60000);

describe('credential provider (Bun)', () => {
  test('answers git credential fill through the bundled helper', async () => {
    const requests: string[] = [];
    const git = createContext({
      env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1' },
      credential: {
        provider: (request) => {
          requests.push(`${request.protocol}://${request.host}`);
          return { username: 'alice', password: 's3cret' };
        },
      },
    });
    const result = await tg.raw(git, ['credential', 'fill'], {
      stdin: 'protocol=https\nhost=example.com\n\n',
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('username=alice\n');
    expect(result.stdout).toContain('password=s3cret\n');
    expect(requests).toEqual(['https://example.com']);
  });
});
