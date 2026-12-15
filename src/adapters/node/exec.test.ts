/**
 * Node.js ExecAdapter smoke tests
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NodeExecAdapter } from './exec.js';

// Normalize path separators for cross-platform comparison
function normalizePath(p: string): string {
  return p.replace(/\\/g, '/');
}

describe('NodeExecAdapter', () => {
  const adapter = new NodeExecAdapter();

  it.each(['spawn', 'spawnStreaming'] as const)('%s writes stdin and closes it', async (method) => {
    for (const stdin of ['', '日本語\n'.repeat(100000)]) {
      const options = {
        argv: [
          process.execPath,
          '-e',
          "const chunks = []; process.stdin.on('data', c => chunks.push(c)); process.stdin.on('end', () => process.stdout.write(Buffer.concat(chunks).toString('base64')));",
        ],
        stdin,
      };
      const result =
        method === 'spawn'
          ? await adapter.spawn(options)
          : await adapter.spawnStreaming(options).wait();
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toBe(Buffer.from(stdin).toString('base64'));
    }
  });

  it.each([
    'spawn',
    'spawnStreaming',
  ] as const)('%s handles early stdin closure', async (method) => {
    const options = {
      argv: [process.execPath, '-e', 'process.exit(1)'],
      stdin: 'x'.repeat(1024 * 1024),
    };
    const result =
      method === 'spawn'
        ? await adapter.spawn(options)
        : await adapter.spawnStreaming(options).wait();
    expect(result.exitCode).toBe(1);
  });

  describe('getCapabilities', () => {
    it('should return node runtime capabilities', () => {
      const caps = adapter.getCapabilities();

      expect(caps.runtime).toBe('node');
      expect(caps.canSpawnProcess).toBe(true);
      expect(caps.canReadEnv).toBe(true);
      expect(caps.canWriteTemp).toBe(true);
      expect(caps.supportsAbortSignal).toBe(true);
      expect(caps.supportsKillSignal).toBe(true);
    });
  });

  describe('spawn', () => {
    it('should execute a simple command', async () => {
      // Use git --version as a cross-platform command
      const result = await adapter.spawn({
        argv: ['git', '--version'],
      });

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('git version');
      expect(result.aborted).toBe(false);
    });

    it('should capture stderr', async () => {
      // Use git with invalid option to produce stderr
      const result = await adapter.spawn({
        argv: ['git', 'status', '--invalid-option-for-testing'],
      });

      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.length).toBeGreaterThan(0);
    });

    it('should return non-zero exit code on failure', async () => {
      // Use git rev-parse in non-repo directory
      const testDir = await mkdtemp(join(tmpdir(), 'type-git-exec-test-'));
      try {
        const result = await adapter.spawn({
          argv: ['git', 'rev-parse', 'HEAD'],
          cwd: testDir,
        });

        expect(result.exitCode).not.toBe(0);
      } finally {
        await rm(testDir, { recursive: true, force: true });
      }
    });

    it('should respect working directory', async () => {
      // Create a unique temp directory for this test
      const testDir = await mkdtemp(join(tmpdir(), 'type-git-exec-test-'));
      try {
        // Use node to print cwd, which works cross-platform
        const result = await adapter.spawn({
          argv: ['node', '-e', 'console.log(process.cwd())'],
          cwd: testDir,
        });

        expect(result.exitCode).toBe(0);
        // Verify the command ran in the correct directory
        // Normalize paths for cross-platform comparison
        expect(normalizePath(result.stdout.trim())).toContain(normalizePath(testDir));
      } finally {
        await rm(testDir, { recursive: true, force: true });
      }
    });

    it('should pass environment variables', async () => {
      // Use node to echo the env var (cross-platform)
      const result = await adapter.spawn({
        argv: ['node', '-e', 'console.log(process.env.TEST_VAR)'],
        env: { TEST_VAR: 'test-value' },
      });

      expect(result.stdout.trim()).toBe('test-value');
    });

    it('should not inherit the parent environment when inheritEnv is false', async () => {
      vi.stubEnv('TYPE_GIT_PARENT_ONLY', 'leaked');
      try {
        // Provide PATH explicitly so node can still be located, but nothing else.
        // Resolve the PATH key case-insensitively (Windows uses `Path`) so the value is
        // not empty there, which would prevent `node` from being found.
        const pathKey = Object.keys(process.env).find((key) => key.toLowerCase() === 'path');
        const result = await adapter.spawn({
          argv: ['node', '-e', 'console.log(process.env.TYPE_GIT_PARENT_ONLY ?? "undefined")'],
          env: { [pathKey ?? 'PATH']: (pathKey && process.env[pathKey]) || '' },
          inheritEnv: false,
        });

        expect(result.stdout.trim()).toBe('undefined');
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('should inherit the parent environment by default', async () => {
      vi.stubEnv('TYPE_GIT_PARENT_ONLY', 'inherited');
      try {
        const result = await adapter.spawn({
          argv: ['node', '-e', 'console.log(process.env.TYPE_GIT_PARENT_ONLY ?? "undefined")'],
          env: { OTHER: 'x' },
        });

        expect(result.stdout.trim()).toBe('inherited');
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('should support AbortSignal', async () => {
      const controller = new AbortController();

      // Start a long-running process using node (cross-platform)
      const promise = adapter.spawn({
        argv: ['node', '-e', 'setTimeout(() => {}, 10000)'],
        signal: controller.signal,
      });

      // Abort after a short delay
      setTimeout(() => controller.abort(), 50);

      const result = await promise;

      expect(result.aborted).toBe(true);
    });

    // The child reports SIGTERM and exits, or ignores it; only SIGKILL stops the ignoring one.
    it.skipIf(process.platform === 'win32')(
      'kills with killSignal on abort, SIGTERM by default',
      async () => {
        const reportTerm =
          "process.on('SIGTERM', () => { process.stdout.write('term\\n'); process.exit(0); });" +
          "console.log('ready'); setTimeout(() => {}, 10000)";
        for (const killSignal of ['SIGTERM', undefined] as const) {
          const controller = new AbortController();
          const result = await adapter.spawn(
            {
              argv: ['node', '-e', reportTerm],
              signal: controller.signal,
              ...(killSignal ? { killSignal } : {}),
            },
            { onStdout: () => controller.abort() },
          );
          expect(result.aborted).toBe(true);
          expect(result.stdout).toContain('term');
        }

        const ignoreTerm =
          "process.on('SIGTERM', () => {}); console.log('ready'); setTimeout(() => {}, 10000)";
        const controller = new AbortController();
        const result = await adapter.spawn(
          { argv: ['node', '-e', ignoreTerm], signal: controller.signal, killSignal: 'SIGKILL' },
          { onStdout: () => controller.abort() },
        );
        expect(result.aborted).toBe(true);
        expect(result.signal).toBe('SIGKILL');
      },
    );

    // Git's remote helper survives a signal to `git fetch` and keeps the output pipes open.
    it.skipIf(process.platform === 'win32')(
      'resolves an abort although a descendant keeps the output open',
      async () => {
        for (const streaming of [false, true]) {
          const controller = new AbortController();
          const options = { argv: ['sh', '-c', 'sleep 3 & wait'], signal: controller.signal };
          const started = Date.now();
          setTimeout(() => controller.abort(), 100);
          const result = streaming
            ? await adapter.spawnStreaming(options).wait()
            : await adapter.spawn(options);
          expect(result.aborted).toBe(true);
          expect(result.signal).toBe('SIGTERM');
          expect(Date.now() - started).toBeLessThan(2000);
        }
      },
    );

    it.skipIf(process.platform === 'win32')(
      'resolves an abort that comes after the process exited with a descendant running',
      async () => {
        const controller = new AbortController();
        const started = Date.now();
        setTimeout(() => controller.abort(), 300);
        const result = await adapter.spawn({
          argv: ['sh', '-c', 'echo done; sleep 3 &'],
          signal: controller.signal,
        });
        expect(result.stdout).toBe('done\n');
        expect(Date.now() - started).toBeLessThan(2000);
      },
    );

    it.skipIf(process.platform === 'win32')(
      'ends the stdout iteration of an aborted streaming handle',
      async () => {
        const controller = new AbortController();
        const handle = adapter.spawnStreaming({
          argv: ['sh', '-c', 'echo first; sleep 3 & wait'],
          signal: controller.signal,
        });
        setTimeout(() => controller.abort(), 200);
        const lines: string[] = [];
        for await (const line of handle.stdout) {
          lines.push(line);
        }
        expect(lines).toEqual(['first']);
        expect((await handle.wait()).aborted).toBe(true);
      },
    );

    it('refuses a killSignal other than SIGTERM or SIGKILL', async () => {
      const options = {
        argv: ['node', '--version'],
        killSignal: 'SIGSTOP' as unknown as 'SIGKILL',
      };
      await expect(adapter.spawn(options)).rejects.toThrow(TypeError);
      expect(() => adapter.spawnStreaming(options)).toThrow(TypeError);
    });

    it('should call stream handlers', async () => {
      const stdoutChunks: string[] = [];
      const stderrChunks: string[] = [];

      // Use node to write to stdout and stderr (cross-platform)
      await adapter.spawn(
        {
          argv: ['node', '-e', 'console.log("out"); console.error("err")'],
        },
        {
          onStdout: (chunk: string): void => {
            stdoutChunks.push(chunk);
          },
          onStderr: (chunk: string): void => {
            stderrChunks.push(chunk);
          },
        },
      );

      expect(stdoutChunks.join('')).toContain('out');
      expect(stderrChunks.join('')).toContain('err');
    });
  });

  describe('spawnStreaming', () => {
    it('should provide async iterable stdout', async () => {
      // Use node to print multiple lines (cross-platform)
      const handle = adapter.spawnStreaming({
        argv: ['node', '-e', 'console.log("line1"); console.log("line2"); console.log("line3")'],
      });

      const lines: string[] = [];
      for await (const line of handle.stdout) {
        lines.push(line);
      }

      await handle.wait();

      expect(lines).toContain('line1');
      expect(lines).toContain('line2');
      expect(lines).toContain('line3');
    });

    it('should wait for completion', async () => {
      // Use git --version as a cross-platform command
      const handle = adapter.spawnStreaming({
        argv: ['git', '--version'],
      });

      const result = await handle.wait();

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('git version');
    });

    it('should support kill', async () => {
      // Use node for a long-running process (cross-platform)
      const handle = adapter.spawnStreaming({
        argv: ['node', '-e', 'setTimeout(() => {}, 10000)'],
      });

      // Kill after a short delay
      setTimeout(() => handle.kill(), 50);

      const result = await handle.wait();

      expect(result.signal).toBeDefined();
    });

    it('should support Symbol.asyncDispose', async () => {
      const handle = adapter.spawnStreaming({
        argv: ['git', '--version'],
      });

      // Verify Symbol.asyncDispose exists
      expect(typeof handle[Symbol.asyncDispose]).toBe('function');

      // Call dispose and verify it cleans up properly
      await handle[Symbol.asyncDispose]();
    });

    it('should work with await using syntax', async () => {
      // Test that await using syntax compiles and executes without error
      // The disposal is implicit - we verify the process completes cleanly
      await (async () => {
        await using handle = adapter.spawnStreaming({
          argv: ['git', '--version'],
        });

        // Use the handle
        for await (const line of handle.stdout) {
          expect(line).toContain('git');
          break; // Just read one line
        }
        // Handle will be disposed when scope exits
      })();

      // If we reach here without hanging, disposal worked
    });

    it('should dispose properly on early exit', async () => {
      // Test that disposal happens even when exception is thrown
      const startTime = Date.now();

      try {
        await using _handle = adapter.spawnStreaming({
          argv: ['node', '-e', 'setTimeout(() => {}, 10000)'],
        });

        // Throw to simulate early exit
        throw new Error('Early exit');
      } catch {
        // Expected error
      }

      // If disposal didn't kill the process, this would take 10 seconds
      // Instead it should be nearly instant
      const elapsed = Date.now() - startTime;
      expect(elapsed).toBeLessThan(5000);
      await Promise.resolve(); // Satisfy lint rule
    });
  });

  describe('resource management patterns', () => {
    describe('legacy pattern (try-finally)', () => {
      it('should cleanup with explicit kill() in finally block', async () => {
        const handle = adapter.spawnStreaming({
          argv: ['node', '-e', 'setTimeout(() => {}, 10000)'],
        });

        try {
          // Simulate some work
          const iterator = handle.stdout[Symbol.asyncIterator]();
          // Don't consume - just verify we can access it
          expect(iterator).toBeDefined();
        } finally {
          handle.kill();
        }

        const result = await handle.wait();
        expect(result.signal).toBeDefined();
      });

      it('should cleanup with explicit kill() on exception', async () => {
        const handle = adapter.spawnStreaming({
          argv: ['node', '-e', 'setTimeout(() => {}, 10000)'],
        });

        try {
          throw new Error('Simulated error');
        } catch {
          // Expected
        } finally {
          handle.kill();
        }

        const result = await handle.wait();
        expect(result.signal).toBeDefined();
      });
    });

    describe('modern pattern (await using)', () => {
      it('should auto-cleanup when scope exits normally', async () => {
        const startTime = Date.now();

        await (async () => {
          await using handle = adapter.spawnStreaming({
            argv: ['node', '-e', 'setTimeout(() => {}, 10000)'],
          });

          // Simulate some work
          const iterator = handle.stdout[Symbol.asyncIterator]();
          expect(iterator).toBeDefined();
          // Scope exits - dispose is called automatically
        })();

        // Should complete quickly (process killed by dispose)
        const elapsed = Date.now() - startTime;
        expect(elapsed).toBeLessThan(5000);
      });

      it('should auto-cleanup when exception is thrown', async () => {
        const startTime = Date.now();

        try {
          await using _handle = adapter.spawnStreaming({
            argv: ['node', '-e', 'setTimeout(() => {}, 10000)'],
          });

          throw new Error('Simulated error');
        } catch {
          // Expected
        }

        // Should complete quickly (process killed by dispose)
        const elapsed = Date.now() - startTime;
        expect(elapsed).toBeLessThan(5000);
        await Promise.resolve(); // Satisfy lint rule
      });
    });

    describe('pattern comparison', () => {
      it('both patterns should produce equivalent results', async () => {
        // Legacy pattern
        const legacyHandle = adapter.spawnStreaming({
          argv: ['git', '--version'],
        });
        let legacyOutput = '';
        try {
          for await (const line of legacyHandle.stdout) {
            legacyOutput += line;
          }
        } finally {
          // kill() is optional here since process completed naturally
        }
        const legacyResult = await legacyHandle.wait();

        // Modern pattern
        let modernOutput = '';
        let modernResult: Awaited<ReturnType<typeof legacyHandle.wait>> | undefined;
        await (async () => {
          await using handle = adapter.spawnStreaming({
            argv: ['git', '--version'],
          });
          for await (const line of handle.stdout) {
            modernOutput += line;
          }
          modernResult = await handle.wait();
        })();

        // Both should produce same results
        expect(legacyOutput).toBe(modernOutput);
        expect(legacyResult.exitCode).toBe(modernResult?.exitCode);
        expect(legacyResult.stdout).toBe(modernResult?.stdout);
      });
    });
  });
});
