/**
 * Deno Smoke Tests
 *
 * Tests basic functionality of DenoExecAdapter, DenoFsAdapter, and High-level API.
 * Run with: deno test --allow-run --allow-read --allow-write --allow-env --allow-net test/deno/smoke.test.ts
 */

import * as tg from '../support/api.js';
import {
  assertEquals,
  assertExists,
  assert,
} from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  describe,
  it,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
} from 'https://deno.land/std@0.224.0/testing/bdd.ts';
import { DenoExecAdapter } from '../../src/adapters/deno/exec.ts';
import { DenoFsAdapter } from '../../src/adapters/deno/fs.ts';
import { createDenoAdapters, createContext } from '../../src/adapters/deno/index.ts';

/**
 * Whether to use legacy Git version mode.
 * Set TYPE_GIT_USE_LEGACY_VERSION=true for testing with Git 2.25.x
 */
const USE_LEGACY_VERSION = Deno.env.get('TYPE_GIT_USE_LEGACY_VERSION') === 'true';
const isWindows = Deno.build.os === 'windows';

/**
 * On Windows, start Windows PowerShell once. Git for Windows' `sleep` holds the pipes until the
 * adapter's PowerShell ends it after a kill, and PowerShell's first start on a fresh machine can
 * take seconds.
 */
function warmWindowsPowerShell(): void {
  if (isWindows) {
    const systemRoot = Deno.env.get('SystemRoot') ?? 'C:\\Windows';
    new Deno.Command(`${systemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`, {
      args: [
        '-NoProfile',
        '-Command',
        '$null = Get-CimInstance -ClassName Win32_Process -Property ProcessId',
      ],
      stdout: 'null',
      stderr: 'null',
    }).outputSync();
  }
}

describe('DenoExecAdapter', () => {
  const adapter = new DenoExecAdapter();

  it('writes stdin and closes it in both execution modes', async () => {
    for (const stdin of ['', '日本語\n'.repeat(100000)]) {
      for (const streaming of [false, true]) {
        const options = { argv: ['cat'], stdin };
        const result = streaming
          ? await adapter.spawnStreaming(options).wait()
          : await adapter.spawn(options);
        assertEquals(result.exitCode, 0);
        assertEquals(result.stdout, stdin);
      }
    }
  });

  it('handles early stdin closure in both execution modes', async () => {
    for (const streaming of [false, true]) {
      const options = { argv: ['sh', '-c', 'exit 1'], stdin: 'x'.repeat(1024 * 1024) };
      const result = streaming
        ? await adapter.spawnStreaming(options).wait()
        : await adapter.spawn(options);
      assertEquals(result.exitCode, 1);
    }
  });

  describe('getCapabilities', () => {
    it('returns correct capabilities', () => {
      const caps = adapter.getCapabilities();

      assertEquals(caps.runtime, 'deno');
      assertEquals(caps.canSpawnProcess, true);
      assertEquals(caps.canReadEnv, true);
      assertEquals(caps.canWriteTemp, true);
      assertEquals(caps.supportsAbortSignal, true);
      assertEquals(caps.supportsKillSignal, true);
    });
  });

  describe('spawn', () => {
    it('executes simple command', async () => {
      const result = await adapter.spawn({
        argv: ['echo', 'hello'],
      });

      assertEquals(result.stdout.trim(), 'hello');
      assertEquals(result.exitCode, 0);
      assertEquals(result.aborted, false);
    });

    it('captures stderr', async () => {
      const result = await adapter.spawn({
        argv: ['sh', '-c', 'echo error >&2'],
      });

      assertEquals(result.stderr.trim(), 'error');
      assertEquals(result.exitCode, 0);
    });

    it('handles non-zero exit code', async () => {
      const result = await adapter.spawn({
        argv: ['sh', '-c', 'exit 42'],
      });

      assertEquals(result.exitCode, 42);
    });

    it('respects environment variables', async () => {
      const result = await adapter.spawn({
        argv: ['sh', '-c', 'echo $TEST_VAR'],
        env: { TEST_VAR: 'test_value' },
      });

      assertEquals(result.stdout.trim(), 'test_value');
    });

    it('does not leak the parent environment when inheritEnv is false', async () => {
      // Use a test-specific var name to avoid races with concurrently running tests.
      Deno.env.set('TYPE_GIT_SMOKE_NOLEAK', 'leaked');
      try {
        const result = await adapter.spawn({
          // Provide PATH so `sh` can still be located, but nothing else.
          // Deno only clears the parent environment when clearEnv is set, which the
          // adapter does for inheritEnv: false.
          argv: ['sh', '-c', 'echo "${TYPE_GIT_SMOKE_NOLEAK:-undefined}"'],
          env: { PATH: Deno.env.get('PATH') ?? '' },
          inheritEnv: false,
        });

        assertEquals(result.stdout.trim(), 'undefined');
      } finally {
        Deno.env.delete('TYPE_GIT_SMOKE_NOLEAK');
      }
    });

    it('inherits the parent environment by default', async () => {
      // Use a test-specific var name to avoid races with concurrently running tests.
      Deno.env.set('TYPE_GIT_SMOKE_INHERIT', 'inherited');
      try {
        const result = await adapter.spawn({
          argv: ['sh', '-c', 'echo "${TYPE_GIT_SMOKE_INHERIT:-undefined}"'],
          env: { OTHER: 'x' },
        });

        assertEquals(result.stdout.trim(), 'inherited');
      } finally {
        Deno.env.delete('TYPE_GIT_SMOKE_INHERIT');
      }
    });

    it('reports exit code -1 for a process stopped by a signal', async () => {
      const result = await adapter.spawn({ argv: ['sh', '-c', 'kill -TERM $$'] });
      if (isWindows) {
        // Windows has no signals: Git for Windows' sh ends itself with an exit code instead.
        assertEquals(result.signal, undefined);
        assert(result.exitCode !== 0 && result.exitCode !== -1, String(result.exitCode));
      } else {
        assertEquals(result.signal, 'SIGTERM');
        assertEquals(result.exitCode, -1);
      }
    });

    it('handles abort signal', async () => {
      const controller = new AbortController();

      const resultPromise = adapter.spawn({
        argv: ['sleep', '10'],
        signal: controller.signal,
      });

      // Abort after a short delay
      setTimeout(() => controller.abort(), 100);

      const result = await resultPromise;
      assertEquals(result.aborted, true);
    });

    // Git's remote helper outlives a signal to Git; the adapter stops it with Git (given an
    // unscoped --allow-run, as these tests run with).
    it({
      name: 'stops the descendants in the process group on abort',
      ignore: Deno.build.os === 'windows',
      // The killed descendant's pipes close a moment after the call resolves.
      sanitizeOps: false,
      sanitizeResources: false,
      fn: async () => {
        const isRunning = (pid: number): boolean => {
          const ps = new Deno.Command('ps', {
            args: ['-o', 'stat=', '-p', String(pid)],
            stdout: 'piped',
            stderr: 'null',
          }).outputSync();
          const state = new TextDecoder().decode(ps.stdout).trim();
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
        assertEquals(result.aborted, true);
        assert(pid > 0, 'no pid printed');
        const deadline = Date.now() + 2000;
        while (isRunning(pid) && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        const running = isRunning(pid);
        if (running) {
          Deno.kill(pid, 'SIGKILL');
        }
        assertEquals(running, false);
      },
    });

    it({
      name: 'resolves an abort that comes after the process exited with a descendant running',
      // The descendant keeps the output read pending until it exits; wait for that below.
      sanitizeOps: false,
      sanitizeResources: false,
      fn: async () => {
        const controller = new AbortController();
        const started = Date.now();
        const timer = setTimeout(() => controller.abort(), 300);
        const result = await adapter.spawn({
          argv: ['sh', '-c', 'echo done; sleep 1 &'],
          signal: controller.signal,
        });
        clearTimeout(timer);
        assertEquals(result.aborted, true);
        // The output is given up with the wait.
        assertEquals(result.stdout, '');
        assert(Date.now() - started < 900, 'the call waited for the descendant');
        await new Promise((resolve) => setTimeout(resolve, 1200));
      },
    });

    it({
      name: 'resolves an abort although a descendant holds unread standard input',
      // The descendant keeps the blocked write pending until it exits; wait for that below.
      sanitizeOps: false,
      sanitizeResources: false,
      fn: async () => {
        const controller = new AbortController();
        const started = Date.now();
        setTimeout(() => controller.abort(), 100);
        const result = await adapter.spawn({
          argv: ['sh', '-c', 'exec 3<&0; sleep 1 <&3 & wait'],
          stdin: 'x'.repeat(4 << 20),
          signal: controller.signal,
        });
        assertEquals(result.aborted, true);
        assert(Date.now() - started < 800, 'the call waited for the descendant');
        await new Promise((resolve) => setTimeout(resolve, 1200));
      },
    });

    it({
      name: 'resolves an abort that comes while only standard input is still being written',
      sanitizeOps: false,
      sanitizeResources: false,
      fn: async () => {
        // The shell exits at once; the descendant holds only standard input, unread.
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 200);
        const started = Date.now();
        const result = await adapter.spawn({
          argv: ['sh', '-c', 'exec 3<&0; sleep 1 <&3 >/dev/null 2>&1 & exit 0'],
          stdin: 'x'.repeat(4 << 20),
          signal: controller.signal,
        });
        assertEquals(result.aborted, true);
        assert(Date.now() - started < 800, 'the call waited for the descendant');
        await new Promise((resolve) => setTimeout(resolve, 1200));
      },
    });

    it({
      name: 'does not report output that arrives after an aborted call has settled',
      sanitizeOps: false,
      sanitizeResources: false,
      fn: async () => {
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
          assertEquals(result.aborted, true);
          await new Promise((resolve) => setTimeout(resolve, 800));
          assertEquals(chunks, []);
        }
      },
    });

    it('handles already aborted signal', async () => {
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
        assertEquals(result.aborted, true);
        assertEquals(result.signal, undefined);
        assertEquals(Object.hasOwn(result, 'signal'), false);
      }
    });

    it('calls stream handlers', async () => {
      const stdoutChunks: string[] = [];
      const stderrChunks: string[] = [];

      const result = await adapter.spawn(
        {
          argv: ['sh', '-c', 'echo out; echo err >&2'],
        },
        {
          onStdout: (chunk: string) => stdoutChunks.push(chunk),
          onStderr: (chunk: string) => stderrChunks.push(chunk),
        },
      );

      assertEquals(stdoutChunks.join('').trim(), 'out');
      assertEquals(stderrChunks.join('').trim(), 'err');
      assertEquals(result.exitCode, 0);
    });
  });

  describe('spawnStreaming', () => {
    it('provides async iterables for stdout', async () => {
      const handle = adapter.spawnStreaming({
        argv: ['sh', '-c', 'echo line1; echo line2'],
      });

      const lines: string[] = [];
      for await (const line of handle.stdout) {
        lines.push(line);
      }

      const result = await handle.wait();

      assertEquals(lines, ['line1', 'line2']);
      assertEquals(result.exitCode, 0);
    });

    it('stops the process when the caller stops reading stdout', async () => {
      const handle = adapter.spawnStreaming({
        // Bounded, so that a writer that is not stopped fails the test instead of hanging it.
        argv: ['sh', '-c', 'i=0; while [ $i -lt 1000000 ]; do echo line; i=$((i+1)); done'],
      });
      let count = 0;
      for await (const _line of handle.stdout) {
        if (++count === 3) {
          break;
        }
      }
      // As in Node: the closed pipe stops the writer, instead of the output being collected forever.
      const result = await handle.wait();
      if (isWindows) {
        // Windows has no signals: the writer exits with an exit code instead.
        assertEquals(result.signal, undefined);
        assert(result.exitCode !== 0, String(result.exitCode));
      } else {
        assertEquals(result.signal, 'SIGPIPE');
        assertEquals(result.exitCode, -1);
      }
    });

    it('returns at once when the caller stops reading stderr', async () => {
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
      // Deno reports no signal on Windows, where the process is ended with an exit code.
      assertEquals(result.signal, isWindows ? undefined : 'SIGKILL');
      assertEquals(Date.now() - started < 3000, true);
    });

    it('can kill process', async () => {
      const handle = adapter.spawnStreaming({
        argv: ['sleep', '10'],
      });

      handle.kill();
      const result = await handle.wait();

      if (isWindows) {
        // Deno reports no signal on Windows, where the process is ended with an exit code.
        assert(result.exitCode !== 0, String(result.exitCode));
      } else {
        assertExists(result.signal);
      }
    });
  });
});

describe('DenoFsAdapter', () => {
  const adapter = new DenoFsAdapter();
  let tempFile: string;

  beforeAll(async () => {
    tempFile = await adapter.createTempFile('deno-test-');
  });

  afterAll(async () => {
    if (tempFile) {
      await adapter.deleteFile(tempFile);
    }
  });

  describe('createTempFile', () => {
    it('creates a temporary file', async () => {
      assert(tempFile.includes('deno-test-'));
      assertEquals(await adapter.exists(tempFile), true);
    });
  });

  describe('writeFile/readFile', () => {
    it('writes and reads file content', async () => {
      await adapter.writeFile(tempFile, 'test content');
      const content = await adapter.readFile(tempFile);

      assertEquals(content, 'test content');
    });
  });

  describe('exists', () => {
    it('returns true for existing file', async () => {
      assertEquals(await adapter.exists(tempFile), true);
    });

    it('returns false for non-existing file', async () => {
      assertEquals(await adapter.exists('/nonexistent/path/file.txt'), false);
    });
  });

  describe('deleteFile', () => {
    it('deletes file', async () => {
      const toDelete = await adapter.createTempFile('delete-test-');
      assertEquals(await adapter.exists(toDelete), true);

      await adapter.deleteFile(toDelete);
      assertEquals(await adapter.exists(toDelete), false);
    });

    it('handles non-existing file gracefully', async () => {
      // Should not throw
      await adapter.deleteFile('/nonexistent/path/file.txt');
    });
  });

  describe('tailStreaming', () => {
    it('streams new lines from file', async () => {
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

        // Read lines with timeout
        const lines: string[] = [];

        for await (const line of handle.lines) {
          lines.push(line);
          if (lines.length >= 2) {
            break;
          }
        }

        assertEquals(lines, ['line1', 'line2']);
      } finally {
        // Ensure we stop the handle before aborting to clean up timers
        handle?.stop();
        controller.abort();
        // Give time for cleanup
        await new Promise((resolve) => setTimeout(resolve, 100));
        await adapter.deleteFile(testFile);
      }
    });
  });
});

describe('Integration', () => {
  it('can run git --version', async () => {
    const adapter = new DenoExecAdapter();
    const result = await adapter.spawn({
      argv: ['git', '--version'],
    });

    assertEquals(result.exitCode, 0);
    assert(result.stdout.includes('git version'));
  });
});

describe('High-level API with Deno', () => {
  let tempDir: string;
  let git: tg.GitContext;

  beforeAll(async () => {
    git = { runtime: createDenoAdapters() };
    await tg.checkVersion(git, { legacy: USE_LEGACY_VERSION });
  });

  beforeEach(async () => {
    tempDir = await Deno.makeTempDir({ prefix: 'deno-git-test-' });
  });

  afterEach(async () => {
    try {
      await Deno.remove(tempDir, { recursive: true });
    } catch {
      // Ignore errors
    }
  });

  it('can init a repository', async () => {
    const repoPath = `${tempDir}/repo`;
    const repo = await tg.init(git, repoPath);

    assertEquals('workdir' in repo, true);
    if ('workdir' in repo) {
      assertEquals(repo.workdir, repoPath);
    }
  });

  it('can add and commit files', async () => {
    const repoPath = `${tempDir}/repo`;
    const repo = await tg.init(git, repoPath);

    if ('workdir' in repo) {
      // Configure git user
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);

      // Create and add a file
      await Deno.writeTextFile(`${repoPath}/test.txt`, 'hello deno');
      await tg.add(repo, 'test.txt');

      // Check status
      const status = await tg.status(repo);
      assertEquals(
        status.entries.some((e) => e.path === 'test.txt' && e.index === 'A'),
        true,
      );

      // Commit
      const result = await tg.commitEx(repo, { message: 'Initial commit' });
      assertExists(result.hash);
      assert(result.hash.length > 0);
    }
  });

  it('can create and list branches', async () => {
    const repoPath = `${tempDir}/repo`;
    const repo = await tg.init(git, repoPath, { initialBranch: 'main' });

    if ('workdir' in repo) {
      // Create initial commit
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);
      await Deno.writeTextFile(`${repoPath}/README.md`, '# Test');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Initial commit' });

      // Create a new branch
      await tg.branchCreate(repo, 'feature');

      // List branches
      const branches = await tg.branchList(repo);
      assertEquals(
        branches.some((b) => b.name === 'main'),
        true,
      );
      assertEquals(
        branches.some((b) => b.name === 'feature'),
        true,
      );

      // Get current branch
      const current = await tg.branchCurrent(repo);
      assertEquals(current, 'main');
    }
  });

  it('can checkout branches', async () => {
    const repoPath = `${tempDir}/repo`;
    const repo = await tg.init(git, repoPath, { initialBranch: 'main' });

    if ('workdir' in repo) {
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);
      await Deno.writeTextFile(`${repoPath}/README.md`, '# Test');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Initial commit' });

      // Create and checkout a new branch
      await tg.checkout(repo, 'feature', { createBranch: true });

      const current = await tg.branchCurrent(repo);
      assertEquals(current, 'feature');
    }
  });

  it('can use stash operations', async () => {
    const repoPath = `${tempDir}/repo`;
    const repo = await tg.init(git, repoPath);

    if ('workdir' in repo) {
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);
      await Deno.writeTextFile(`${repoPath}/README.md`, '# Test');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Initial commit' });

      // Modify file
      await Deno.writeTextFile(`${repoPath}/README.md`, '# Modified');

      // Stash changes
      await tg.stashPush(repo, { message: 'WIP' });

      // List stash
      const stashList = await tg.stashList(repo);
      assertEquals(stashList.length, 1);
      assert(stashList[0].message.includes('WIP'));

      // Pop stash
      await tg.stashPop(repo);
      const stashListAfter = await tg.stashList(repo);
      assertEquals(stashListAfter.length, 0);
    }
  });

  it('can create and list tags', async () => {
    const repoPath = `${tempDir}/repo`;
    const repo = await tg.init(git, repoPath);

    if ('workdir' in repo) {
      await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
      await tg.raw(repo, ['config', 'user.name', 'Test User']);
      await Deno.writeTextFile(`${repoPath}/README.md`, '# Test');
      await tg.add(repo, 'README.md');
      await tg.commit(repo, { message: 'Initial commit' });

      // Create tag
      await tg.tagCreate(repo, 'v1.0.0', { message: 'Release 1.0.0' });

      // List tags
      const tags = await tg.tagList(repo);
      assert(tags.includes('v1.0.0'));
    }
  });
});

import { checkRepositoryContract } from '../contracts/repository.ts';

Deno.test('shared repository contracts through the Deno entrypoint', async () => {
  const directory = await Deno.makeTempDir({ prefix: 'type-git-deno-contracts-' });
  try {
    const git = createContext({ home: directory, companionBinaries: { gitk: 'git' } });
    await tg.checkVersion(git, { legacy: USE_LEGACY_VERSION });
    await checkRepositoryContract(git, directory, Deno.writeTextFile);
  } finally { await Deno.remove(directory, { recursive: true }); }
});

import { checkWorkflowContract } from '../contracts/workflow.ts';

Deno.test('shared workflow contracts through the Deno entrypoint', async () => {
  const directory = await Deno.makeTempDir({ prefix: 'type-git-deno-workflow-' });
  try {
    const git = createContext({ home: directory });
    await tg.checkVersion(git, { legacy: USE_LEGACY_VERSION });
    await checkWorkflowContract(git, directory, { write: Deno.writeTextFile, read: Deno.readTextFile });
  } finally { await Deno.remove(directory, { recursive: true }); }
});

Deno.test('credential provider answers git credential fill (Deno)', async () => {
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
  assertEquals(result.exitCode, 0);
  assert(result.stdout.includes('username=alice\n'));
  assert(result.stdout.includes('password=s3cret\n'));
  assertEquals(requests, ['https://example.com']);
});
