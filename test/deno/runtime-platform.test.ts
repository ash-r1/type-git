/**
 * Deno platform behavior: a file used as the repository path, and the lock files an aborted Git
 * leaves behind. Runs on Linux and Windows CI.
 * Run with: deno test --allow-run --allow-read --allow-write --allow-env --config deno.json test/deno/runtime-platform.test.ts
 */

import { DenoExecAdapter } from '../../src/adapters/deno/exec.ts';
import { createDenoAdapters } from '../../src/adapters/deno/index.ts';
import { GitError } from '../../src/core/types.ts';
import * as tg from '../support/api.js';

const isWindows = Deno.build.os === 'windows';

const REPOSITORY_LOCATION =
  /^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|NAMESPACE|PREFIX|CEILING_DIRECTORIES|DISCOVERY_ACROSS_FILESYSTEM)$/i;

/** The parent environment without the variables that point Git at another repository. */
function gitEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env = Object.fromEntries(
    Object.entries(Deno.env.toObject()).filter(([name]) => !REPOSITORY_LOCATION.test(name)),
  );
  return { ...env, ...extra };
}

function assert(condition: unknown, message = 'assertion failed'): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEquals<T>(actual: T, expected: T, message = ''): void {
  assert(actual === expected, `expected ${String(expected)}, got ${String(actual)} ${message}`);
}

function exists(path: string): boolean {
  try {
    Deno.statSync(path);
    return true;
  } catch {
    return false;
  }
}

const adapter = new DenoExecAdapter();

/** Run `body` in a fresh temporary directory. */
async function inTempDir(body: (base: string) => Promise<void>): Promise<void> {
  const base = await Deno.realPath(await Deno.makeTempDir({ prefix: 'type-git-deno-platform-' }));
  try {
    await body(base);
  } finally {
    // On Windows a process left running by an abort can still hold the directory.
    await Deno.remove(base, { recursive: true }).catch(() => undefined);
  }
}

Deno.test('Deno: opening a file path is NonZeroExit, not SpawnFailed', () =>
  inTempDir(async (base) => {
    const file = `${base}${isWindows ? '\\' : '/'}file.txt`;
    await Deno.writeTextFile(file, 'not a repository\n');

    // Record how Deno reports a file used as the working directory.
    const startError = await adapter
      .spawn({ argv: ['git', '--version'], cwd: file })
      .then((result) => `started: exit ${result.exitCode}`)
      .catch((error: unknown) => (error instanceof Error ? error.message : String(error)));
    console.log(`[platform-probe] deno ${Deno.build.os} file cwd: ${startError}`);

    const error = await tg
      .openRepo({ runtime: createDenoAdapters() }, file)
      .catch((e: unknown) => e);
    assert(error instanceof GitError, String(error));
    console.log(`[platform-probe] deno ${Deno.build.os} open file: ${error.message}`);
    assertEquals(error.kind, 'NonZeroExit');
    assert(
      error.message.startsWith(`Not a git repository: ${file} (cannot change to '${file}': `),
      error.message,
    );
  }),
);

Deno.test('Deno: an aborted commit leaves index.lock on Windows only', () =>
  inTempDir(async (base) => {
    const run = async (args: string[]): Promise<void> => {
      const result = await adapter.spawn({
        argv: ['git', '-C', base, ...args],
        env: gitEnv(),
        inheritEnv: false,
      });
      assertEquals(result.exitCode, 0, result.stderr);
    };
    const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
    await run(['init', '-q']);
    await Deno.writeTextFile(`${base}/f.txt`, 'a\n');
    await run(['add', 'f.txt']);
    await run([...identity, 'commit', '-qm', 'init']);
    await Deno.writeTextFile(`${base}/f.txt`, 'b\n');

    const lock = `${base}/.git/index.lock`;
    const controller = new AbortController();
    const pending = adapter.spawn({
      argv: ['git', '-C', base, ...identity, 'commit', '-a'],
      env: gitEnv({ GIT_EDITOR: 'sleep 5; :' }),
      inheritEnv: false,
      signal: controller.signal,
    });
    const deadline = Date.now() + 10_000;
    while (!exists(lock) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert(exists(lock), 'index.lock never appeared');
    controller.abort();
    const result = await pending;
    assert(result.aborted);
    console.log(
      `[platform-probe] deno ${Deno.build.os} abort: signal=${result.signal} exit=${result.exitCode} lock left=${exists(lock)}`,
    );
    assertEquals(exists(lock), isWindows);
  }),
);

Deno.test({
  name: 'Deno: runs Git from PATH when the repository directory holds git.exe',
  ignore: !isWindows,
  fn: () =>
    inTempDir(async (base) => {
      const repoPath = `${base}\\repo`;
      const repo = await tg.init({ runtime: createDenoAdapters() }, repoPath);
      // A stand-in that only prints the host name.
      const systemRoot = Deno.env.get('SystemRoot') ?? 'C:\\Windows';
      await Deno.copyFile(`${systemRoot}\\System32\\hostname.exe`, `${repoPath}\\git.exe`);
      const result = await tg.raw(repo, ['--version']);
      console.log(`[platform-probe] deno repository git.exe: ${JSON.stringify(result.stdout)}`);
      assert(result.stdout.startsWith('git version '), result.stdout);
    }),
});
