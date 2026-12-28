/**
 * Bun platform behavior: a file used as the repository path, the lock files an aborted Git
 * leaves behind, and the remote helper an aborted transfer leaves running. Runs on Linux, macOS
 * and Windows CI.
 * Run with: bun test test/bun/runtime-platform.test.ts
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { type AddressInfo, createServer, type Socket } from 'node:net';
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
    expect(direct.stdout).toMatch(/^git version /);
    const result = await tg.raw(repo, ['--version']);
    console.log(`[platform-probe] bun repository git.exe: ${JSON.stringify(result.stdout)}`);
    expect(result.stdout).toMatch(/^git version /);
  });
});

const PROXY_VARIABLES = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'http_proxy',
  'https_proxy',
  'ALL_PROXY',
  'all_proxy',
  'NO_PROXY',
  'no_proxy',
];

/**
 * On Windows the descendants are ended from Windows PowerShell, whose first start on a fresh
 * runner took up to 5 seconds in CI (later ones about half a second), and once apparently more
 * than 20. Start it once beforehand, and allow a minute.
 */
const HELPER_STOP_MS = isWindows ? 60_000 : 3000;

function warmWindowsPowerShell(): void {
  if (isWindows) {
    const systemRoot = process.env.SystemRoot ?? 'C:\\Windows';
    Bun.spawnSync([
      join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      '-NoProfile',
      '-Command',
      '$null = Get-CimInstance -ClassName Win32_Process -Property ProcessId',
    ]);
  }
}

/** The Git and PowerShell processes, for a failure on Windows. */
function windowsProcesses(): string {
  const listing = Bun.spawnSync([
    'powershell.exe',
    '-NoProfile',
    '-Command',
    'Get-CimInstance Win32_Process | ForEach-Object { ' +
      '"$($_.ProcessId) ppid=$($_.ParentProcessId) ' +
      "$($_.CreationDate.ToString('HH:mm:ss.fff')) $($_.CommandLine)\" }",
  ]);
  return listing.stdout
    .toString()
    .split(/\r?\n/)
    .filter((line) => /git|powershell/i.test(line))
    .join('\n');
}

async function waitUntil(condition: () => boolean, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (condition()) {
      return true;
    }
    await Bun.sleep(25);
  }
  return condition();
}

// Git does not stop its remote helper when it is stopped, so the adapter stops Git's descendants
// too: by process group on POSIX, and from Windows PowerShell after Git on Windows. The server
// accepts connections and never answers; each abort must close the helper's connection. A process
// the test started before Git must keep running (a coarse check: it is not Git's descendant).
describe('Bun aborting a transfer', () => {
  test('stops the remote helper of clone, fetch and push, and nothing else', async () => {
    const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-bun-helper-')));
    const sockets = new Set<Socket>();
    const server = createServer((socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => undefined);
      socket.resume();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/stall.git`;
    const sibling = Bun.spawn([process.execPath, '-e', 'setInterval(() => {}, 60000)']);
    let controller = new AbortController();
    try {
      const home = join(base, 'home');
      await mkdir(home);
      const ctx = {
        runtime: createBunAdapters(),
        home,
        inheritEnv: { remove: PROXY_VARIABLES },
        env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1' },
      };
      const work = join(base, 'work');
      const repo = await tg.init(ctx, work);
      await tg.raw(repo, [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.com',
        'commit',
        '-q',
        '--allow-empty',
        '-m',
        'initial',
      ]);
      await tg.raw(repo, ['remote', 'add', 'origin', url]);
      warmWindowsPowerShell();

      const runs: [string, (signal: AbortSignal) => Promise<unknown>][] = [
        ['clone', (signal) => tg.clone(ctx, url, join(base, 'clone'), { signal })],
        ['fetch', (signal) => tg.fetch(repo, { remote: 'origin', signal })],
        [
          'push',
          (signal) => tg.push(repo, { remote: 'origin', refspec: 'HEAD:refs/heads/main', signal }),
        ],
      ];
      for (const [name, run] of runs) {
        controller = new AbortController();
        const pending = run(controller.signal).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect(await waitUntil(() => sockets.size > 0, 10_000)).toBe(true);
        const abortedAt = Date.now();
        controller.abort();
        const error = await pending;
        expect(error).toBeInstanceOf(GitError);
        expect((error as GitError).kind).toBe('Aborted');
        const closed = await waitUntil(() => sockets.size === 0, HELPER_STOP_MS);
        const after = Date.now() - abortedAt;
        console.log(
          `[platform-probe] bun ${process.platform} ${name}: closed=${closed} after ${after} ms`,
        );
        if (!closed && isWindows) {
          console.log(`[platform-probe] bun pid ${process.pid}:\n${windowsProcesses()}`);
        }
        expect(closed).toBe(true);
      }
      expect(sibling.exitCode).toBeNull();
    } finally {
      // A failed check leaves no Git running.
      controller.abort();
      sibling.kill();
      await sibling.exited;
      for (const socket of sockets) {
        socket.destroy();
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(base, { recursive: true, force: true }).catch(() => undefined);
    }
  }, 240_000);
});
