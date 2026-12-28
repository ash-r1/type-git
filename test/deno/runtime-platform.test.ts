/**
 * Deno platform behavior: a file used as the repository path, the lock files an aborted Git
 * leaves behind, and the remote helper an aborted transfer leaves running. Runs on Linux, macOS
 * and Windows CI.
 * Run with: deno test --allow-run --allow-read --allow-write --allow-env --allow-net
 *   --config deno.json test/deno/runtime-platform.test.ts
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

/** The Git and PowerShell processes, for a failure on Windows. */
function windowsProcesses(): string {
  const listing = new Deno.Command('powershell.exe', {
    args: [
      '-NoProfile',
      '-Command',
      'Get-CimInstance Win32_Process | ForEach-Object { ' +
        '"$($_.ProcessId) ppid=$($_.ParentProcessId) ' +
        "$($_.CreationDate.ToString('HH:mm:ss.fff')) $($_.CommandLine)\" }",
    ],
    stderr: 'null',
  }).outputSync();
  return new TextDecoder()
    .decode(listing.stdout)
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
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return condition();
}

// Git does not stop its remote helper when it is stopped, so the adapter stops Git's descendants
// too: by process group on POSIX, and from Windows PowerShell after Git on Windows. The server
// accepts connections and never answers; each abort must close the helper's connection. A process
// the test started before Git must keep running (a coarse check: it is not Git's descendant).
Deno.test('Deno: an aborted transfer stops the remote helper, and nothing else', () =>
  inTempDir(async (base) => {
    const listener = Deno.listen({ hostname: '127.0.0.1', port: 0 });
    const conns = new Set<Deno.Conn>();
    let open = 0;
    const reading: Promise<void>[] = [];
    const accepting = (async () => {
      for await (const conn of listener) {
        conns.add(conn);
        open += 1;
        // Read, so that the helper's close is noticed; never answer.
        reading.push(
          (async () => {
            const buffer = new Uint8Array(4096);
            try {
              while ((await conn.read(buffer)) !== null) {
                // Discard the request.
              }
            } catch {
              // The helper was ended.
            } finally {
              open -= 1;
              conns.delete(conn);
              try {
                conn.close();
              } catch {
                // Already closed.
              }
            }
          })(),
        );
      }
    })();
    const url = `http://127.0.0.1:${(listener.addr as Deno.NetAddr).port}/stall.git`;
    const sibling = new Deno.Command(Deno.execPath(), {
      args: ['eval', 'setTimeout(() => {}, 120000)'],
      stdout: 'null',
      stderr: 'null',
    }).spawn();
    let siblingExited = false;
    const siblingStatus = sibling.status.then((status) => {
      siblingExited = true;
      return status;
    });
    let controller = new AbortController();
    try {
      const home = `${base}/home`;
      await Deno.mkdir(home);
      const ctx = {
        runtime: createDenoAdapters(),
        home,
        inheritEnv: { remove: PROXY_VARIABLES },
        env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1' },
      };
      const repo = await tg.init(ctx, `${base}/work`);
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
        ['clone', (signal) => tg.clone(ctx, url, `${base}/clone`, { signal })],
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
        assert(await waitUntil(() => open > 0, 10_000), `${name}: the helper never connected`);
        const abortedAt = Date.now();
        controller.abort();
        const error = await pending;
        assert(error instanceof GitError, String(error));
        assertEquals(error.kind, 'Aborted');
        const closed = await waitUntil(() => open === 0, HELPER_STOP_MS);
        const after = Date.now() - abortedAt;
        console.log(
          `[platform-probe] deno ${Deno.build.os} ${name}: closed=${closed} after ${after} ms`,
        );
        if (!closed && isWindows) {
          console.log(`[platform-probe] deno pid ${Deno.pid}:\n${windowsProcesses()}`);
        }
        assert(closed, `${name}: the helper kept its connection open`);
      }
      assert(!siblingExited, 'the process started beside Git was stopped');
    } finally {
      // A failed check leaves no Git running and no connection to wait for.
      controller.abort();
      for (const conn of conns) {
        try {
          conn.close();
        } catch {
          // Already closed.
        }
      }
      sibling.kill();
      await siblingStatus;
      listener.close();
      await accepting.catch(() => undefined);
      await Promise.all(reading);
    }
  }),
);
