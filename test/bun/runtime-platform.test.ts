/**
 * Bun platform behavior: a file used as the repository path, and the lock files an aborted Git
 * leaves behind. Runs on Linux and Windows CI.
 * Run with: bun test test/bun/runtime-platform.test.ts
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitError } from '../../src/core/types.js';
import { BunExecAdapter } from '../../src/adapters/bun/exec.js';
import { createBunAdapters } from '../../src/adapters/bun/index.js';
import * as tg from '../support/api.js';

const isWindows = process.platform === 'win32';

/** The parent environment without the variables that point Git at another repository. */
function gitEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && !REPOSITORY_LOCATION.test(name)) {
      env[name] = value;
    }
  }
  return { ...env, ...extra };
}

const REPOSITORY_LOCATION =
  /^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|NAMESPACE|PREFIX|CEILING_DIRECTORIES|DISCOVERY_ACROSS_FILESYSTEM)$/i;

describe('Bun on this platform', () => {
  const adapter = new BunExecAdapter();
  let base: string;

  beforeEach(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-bun-platform-')));
  });

  afterEach(async () => {
    // On Windows a process left running by an abort can still hold the directory.
    await rm(base, { recursive: true, force: true }).catch(() => undefined);
  });

  test('opening a file path is NonZeroExit, not SpawnFailed', async () => {
    const file = join(base, 'file.txt');
    await writeFile(file, 'not a repository\n');

    // Record how Bun reports a file used as the working directory.
    const startError = await adapter
      .spawn({ argv: ['git', '--version'], cwd: file })
      .then((result) => `started: exit ${result.exitCode}`)
      .catch((error: unknown) => (error instanceof Error ? error.message : String(error)));
    console.log(`[platform-probe] bun ${process.platform} file cwd: ${startError}`);

    const error = await tg
      .openRepo({ runtime: createBunAdapters() }, file)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    console.log(`[platform-probe] bun ${process.platform} open file: ${(error as GitError).message}`);
    expect((error as GitError).kind).toBe('NonZeroExit');
    expect((error as GitError).message).toStartWith(
      `Not a git repository: ${file} (cannot change to '${file}': `,
    );
  });

  test('an aborted commit leaves index.lock on Windows only', async () => {
    const run = async (args: string[]): Promise<void> => {
      const result = await adapter.spawn({
        argv: ['git', '-C', base, ...args],
        env: gitEnv(),
        inheritEnv: false,
      });
      expect(result.exitCode).toBe(0);
    };
    await run(['init', '-q']);
    await writeFile(join(base, 'f.txt'), 'a\n');
    await run(['add', 'f.txt']);
    await run(['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'init']);
    await writeFile(join(base, 'f.txt'), 'b\n');

    const lock = join(base, '.git', 'index.lock');
    const controller = new AbortController();
    const pending = adapter.spawn({
      argv: ['git', '-C', base, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-a'],
      env: gitEnv({ GIT_EDITOR: 'sleep 5; :' }),
      inheritEnv: false,
      signal: controller.signal,
    });
    const deadline = Date.now() + 10_000;
    while (!existsSync(lock) && Date.now() < deadline) {
      await Bun.sleep(50);
    }
    expect(existsSync(lock)).toBe(true);
    controller.abort();
    const result = await pending;
    expect(result.aborted).toBe(true);
    console.log(
      `[platform-probe] bun ${process.platform} abort: signal=${result.signal} exit=${result.exitCode} lock left=${existsSync(lock)}`,
    );
    expect(existsSync(lock)).toBe(isWindows);
  });
  test.skipIf(!isWindows)('runs Git from PATH when the repository directory holds git.exe', async () => {
    const repoPath = join(base, 'repo');
    const repo = await tg.init({ runtime: createBunAdapters() }, repoPath);
    // A stand-in that only prints the host name.
    const standIn = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'hostname.exe');
    await copyFile(standIn, join(repoPath, 'git.exe'));
    const direct = await adapter.spawn({ argv: ['git', '--version'], cwd: repoPath });
    console.log(`[platform-probe] bun adapter, git.exe in cwd: ${JSON.stringify(direct.stdout)}`);
    const result = await tg.raw(repo, ['--version']);
    console.log(`[platform-probe] bun repository git.exe: ${JSON.stringify(result.stdout)}`);
    expect(result.stdout).toMatch(/^git version /);
  });
});
