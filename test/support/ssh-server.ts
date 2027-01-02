/**
 * A real OpenSSH server for the Bun and Deno transfer tests (`test/bun/ssh-real.test.ts`,
 * `test/deno/ssh-real.test.ts`), with the checks they share. The Node.js suite has its own copy
 * in `src/impl/ssh-real.test.ts`, which also runs on Windows.
 *
 * `sshd` runs on 127.0.0.1 as the current user, with throw-away host and client keys, and runs
 * every command through `dispatch.sh` (a forced command in `authorized_keys`), which puts Git's
 * exec path first in `PATH` and never answers for a repository whose path contains `stall`.
 * Only Node.js APIs are used, so that Bun and Deno run the same code, and `ps` lists processes, so
 * Windows is not supported: {@link startSshServer} returns `undefined` there, and where no `sshd`
 * is found, unless `TYPE_GIT_REQUIRE_SSHD=true`.
 */

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import type { RuntimeAdapters } from '../../src/core/adapters.js';
import type { GitContext } from '../../src/core/context.js';
import { GitError, type GitErrorCategory } from '../../src/core/types.js';
import * as tg from './api.js';

/** The `sshd` to run: `TYPE_GIT_SSHD`, `/usr/sbin/sshd` or `/usr/bin/sshd`; none on Windows. */
export function findSshd(): string | undefined {
  if (process.platform === 'win32') {
    return undefined;
  }
  const candidates = [process.env.TYPE_GIT_SSHD, '/usr/sbin/sshd', '/usr/bin/sshd'];
  const found = candidates.find((path) => path !== undefined && path !== '' && existsSync(path));
  if (found === undefined && process.env.TYPE_GIT_REQUIRE_SSHD === 'true') {
    throw new Error('TYPE_GIT_REQUIRE_SSHD=true but no sshd was found: set TYPE_GIT_SSHD');
  }
  return found;
}

/** Quotes a value for the shell Git runs `GIT_SSH_COMMAND` with. */
function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (address === null || typeof address === 'string') {
    throw new Error('Expected a TCP address');
  }
  return address.port;
}

function accepts(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function check(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function rejection(run: () => Promise<unknown>): Promise<GitError> {
  const error = await run().then(
    () => undefined,
    (e: unknown) => e,
  );
  check(error instanceof GitError, `expected a GitError, got ${String(error)}`);
  return error;
}

function checkError(error: GitError, kind: string, category?: GitErrorCategory): void {
  check(
    error.kind === kind && (category === undefined || error.category === category),
    `expected ${kind}${category ? `/${category}` : ''}, got ${error.kind}/${error.category}: ` +
      error.context.stderr,
  );
}

/** A running server and what the checks need from it. */
export type SshServer = {
  readonly tempDir: string;
  readonly port: number;
  /** The server's log so far. */
  log(): string;
  /** Stops `sshd` and the commands it left running, and removes the temporary directory. */
  stop(): Promise<void>;
};

/** Starts `sshd`, or returns `undefined` where {@link findSshd} finds none. */
export async function startSshServer(): Promise<SshServer | undefined> {
  const sshd = findSshd();
  if (sshd === undefined) {
    return undefined;
  }
  // `realpath`: macOS's temporary directory is behind a symbolic link, and `ps` shows real paths.
  const tempDir = await realpath(await mkdtemp(join(tmpdir(), 'type-git-ssh-rt-')));
  await mkdir(join(tempDir, 'home'));
  for (const key of ['host_key', 'client_key', 'other_key']) {
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', join(tempDir, key)]);
  }
  const execPath = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
  const dispatch = join(tempDir, 'dispatch.sh');
  const stallPids = join(tempDir, 'stall.pids');
  await writeFile(
    dispatch,
    '#!/bin/sh\n' +
      `PATH=${shellQuote(execPath)}:$PATH; export PATH\n` +
      `case "$SSH_ORIGINAL_COMMAND" in *stall*) echo $$ >> ${shellQuote(stallPids)}; exec sleep 60 ;; esac\n` +
      'eval "exec $SSH_ORIGINAL_COMMAND"\n',
  );
  await chmod(dispatch, 0o755);
  const clientPub = execFileSync('ssh-keygen', ['-y', '-f', join(tempDir, 'client_key')], {
    encoding: 'utf8',
  }).trim();
  // The forced command runs through the user's shell, inside a double-quoted option value.
  const forced = shellQuote(dispatch).replace(/["\\]/g, '\\$&');
  await writeFile(
    join(tempDir, 'authorized_keys'),
    `command="${forced}",no-pty,no-port-forwarding ${clientPub}\n`,
  );
  const port = await freePort();
  const config = join(tempDir, 'sshd_config');
  await writeFile(
    config,
    [
      `Port ${port}`,
      'ListenAddress 127.0.0.1',
      `HostKey "${join(tempDir, 'host_key')}"`,
      `PidFile "${join(tempDir, 'sshd.pid')}"`,
      `AuthorizedKeysFile "${join(tempDir, 'authorized_keys')}"`,
      'StrictModes no',
      'PasswordAuthentication no',
      'KbdInteractiveAuthentication no',
      'MaxStartups 50',
      '',
    ].join('\n'),
  );
  let log = '';
  const child: ChildProcess = spawn(sshd, ['-D', '-e', '-f', config], { stdio: 'pipe' });
  child.stderr?.on('data', (data: Uint8Array) => {
    log += new TextDecoder().decode(data);
  });
  for (let i = 0; i < 100 && child.exitCode === null && !(await accepts(port)); i++) {
    await sleep(100);
  }
  if (child.exitCode !== null || !(await accepts(port))) {
    child.kill();
    await rm(tempDir, { recursive: true, force: true, maxRetries: 5 });
    // Run as root, sshd also needs its privilege separation directory (`/run/sshd` on Linux).
    throw new Error(
      `sshd did not start (exit code ${child.exitCode}; as root it needs /run/sshd):\n${log}`,
    );
  }
  const hostPub = execFileSync('ssh-keygen', ['-y', '-f', join(tempDir, 'host_key')], {
    encoding: 'utf8',
  }).trim();
  await writeFile(join(tempDir, 'known_hosts'), `[127.0.0.1]:${port} ${hostPub}\n`);
  return {
    tempDir,
    port,
    log: () => log,
    async stop() {
      const exited = new Promise<void>((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) {
          resolve();
        } else {
          child.once('exit', () => resolve());
        }
      });
      child.kill();
      await Promise.race([exited, sleep(5000)]);
      // The server keeps running a command its client left (here `sleep`); end those it started.
      if (existsSync(stallPids)) {
        const pids = readFileSync(stallPids, 'utf8').split('\n').filter(Boolean).join(' ');
        try {
          execFileSync('sh', ['-c', `kill ${pids} 2>/dev/null`]);
        } catch {
          // Already gone.
        }
      }
      await rm(tempDir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

/** One check of {@link SSH_CHECKS}: a name, a time limit, and what it runs against a server. */
export type SshCheck = {
  name: string;
  timeout: number;
  run(server: SshServer, runtime: RuntimeAdapters): Promise<void>;
};

/** What the checks need from `server`: URLs, contexts, repositories, process checks. */
function tools(server: SshServer, runtime: RuntimeAdapters) {
  const { tempDir, port } = server;
  // `os.userInfo().username` is `unknown` in Bun where `USER` is not set.
  const user = execFileSync('id', ['-un'], { encoding: 'utf8' }).trim();
  const clientKey = join(tempDir, 'client_key');
  const knownHosts = join(tempDir, 'known_hosts');
  const stallPids = join(tempDir, 'stall.pids');
  const base = `ssh://${user}@127.0.0.1:${port}`;
  const url = (bare: string): string => `${base}${bare}`;

  function sshCommand(extra: string[] = [], key = clientKey, hosts = knownHosts): string {
    return [
      'ssh',
      '-i',
      shellQuote(key),
      '-o IdentitiesOnly=yes -o BatchMode=yes',
      // ssh splits the option's value at spaces (it takes several files) unless it is quoted.
      `-o ${shellQuote(`UserKnownHostsFile="${hosts}"`)}`,
      ...extra,
    ].join(' ');
  }

  function context(command = sshCommand()): GitContext {
    return {
      runtime,
      home: join(tempDir, 'home'),
      env: { GIT_SSH_COMMAND: command, GIT_SSH_VARIANT: 'ssh', GIT_TERMINAL_PROMPT: '0' },
    };
  }

  const stalled = (): number =>
    existsSync(stallPids) ? readFileSync(stallPids, 'utf8').split('\n').filter(Boolean).length : 0;

  /** Aborts once the server has started one more stalled command than `before` (or after 20 s). */
  /** Aborts once the server has started one more stalled command; returns its count and when. */
  async function abortWhenStalled(
    controller: AbortController,
    before: number,
  ): Promise<{ count: number; abortedAt: number }> {
    const deadline = Date.now() + 20_000;
    while (stalled() <= before && Date.now() < deadline) {
      await sleep(50);
    }
    const count = stalled();
    const abortedAt = Date.now();
    controller.abort();
    return { count, abortedAt };
  }

  /** Commits `files` in a new repository and makes a bare copy of it. */
  function bareRepository(name: string, files: Record<string, Uint8Array | string>): string {
    const work = join(tempDir, `${name}-work`);
    const bare = join(tempDir, `${name}.git`);
    // `init -b` arrived in Git 2.28.
    execFileSync('git', ['init', '-q', work]);
    execFileSync('git', ['-C', work, 'symbolic-ref', 'HEAD', 'refs/heads/main']);
    for (const [file, content] of Object.entries(files)) {
      writeFileSync(join(work, file), content);
    }
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: 'T',
      GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 'T',
      GIT_COMMITTER_EMAIL: 't@example.com',
    };
    execFileSync('git', ['-C', work, 'add', '.'], { env });
    execFileSync('git', ['-C', work, 'commit', '-q', '-m', name], { env });
    execFileSync('git', ['clone', '-q', '--bare', work, bare]);
    return bare;
  }

  /**
   * The processes of the test, other than `sshd` and what it runs, that are still there after up
   * to two seconds: Git and the ssh client it started must be gone once an abort settles. A process
   * is the test's when it runs below this one, or when its command line names the test's temporary
   * directory (the ssh client's key, Git's `-C` path): a client that outlives Git is reparented
   * and no longer runs below this process.
   */
  async function leftovers(): Promise<string[]> {
    const server = (args: string) => /^sshd\b|\/sshd\b/.test(args);
    let left: string[] = [];
    for (let i = 0; i < 20; i++) {
      const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,stat=,args='], { encoding: 'utf8' })
        .split('\n')
        .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/))
        .filter((match): match is RegExpMatchArray => match !== null)
        .map(([, pid, ppid, stat, args]) => ({
          pid: pid as string,
          ppid: ppid as string,
          stat: stat as string,
          args: args as string,
        }));
      const byPid = new Map(rows.map((row) => [row.pid, row]));
      // `sshd` and its sessions are the server's; `ps` itself is this check's.
      const ignored = (row: (typeof rows)[number]): boolean => {
        if (/^(?:\S*\/)?ps\s/.test(row.args)) {
          return true;
        }
        for (let at: typeof row | undefined = row, n = 0; at && n < 64; n++) {
          if (server(at.args)) {
            return true;
          }
          at = byPid.get(at.ppid);
        }
        return false;
      };
      const below = (row: (typeof rows)[number]): boolean => {
        for (let at = byPid.get(row.ppid), n = 0; at && n < 64; n++) {
          if (at.pid === String(process.pid)) {
            return true;
          }
          at = byPid.get(at.ppid);
        }
        return row.ppid === String(process.pid);
      };
      left = rows
        .filter((row) => row.pid !== String(process.pid) && !row.stat.startsWith('Z'))
        .filter((row) => below(row) || row.args.includes(tempDir))
        .filter((row) => !ignored(row))
        .map((row) => `${row.pid} ${row.args}`);
      if (left.length === 0) {
        return left;
      }
      await sleep(100);
    }
    return left;
  }

  async function checkNoLeftovers(): Promise<void> {
    const left = await leftovers();
    check(left.length === 0, `processes left after the abort:\n${left.join('\n')}`);
  }

  const git = context();
  return {
    tempDir,
    port,
    user,
    url,
    git,
    clientKey,
    context,
    sshCommand,
    stalled,
    abortWhenStalled,
    bareRepository,
    checkNoLeftovers,
  };
}

/**
 * The transfers over a server that the Bun and Deno suites run: clone, fetch, push
 * and `lsRemote`; an abort while the server has not answered and while data flows, which must
 * reject with kind `Aborted` and leave no Git or ssh process of the test behind; a shared
 * connection (`ControlMaster`) that an abort leaves running; and how ssh's own failures are
 * classified.
 */
export const SSH_CHECKS: readonly SshCheck[] = [
  {
    name: 'clones, fetches, pushes and lists refs',
    timeout: 60_000,
    async run(server, runtime) {
      const { tempDir, url, git, bareRepository } = tools(server, runtime);
      const bare = bareRepository('small', { 'a.txt': 'hello\n' });
      const refs = await tg.lsRemote(git, url(bare)).catch((e: unknown) => {
        throw new Error(`${String(e)}\nsshd: ${server.log()}`);
      });
      check(
        refs.refs.some((r) => r.name === 'refs/heads/main'),
        'lsRemote lists refs/heads/main',
      );
      const clone = await tg.clone(git, url(bare), join(tempDir, 'small-clone'));
      await tg.fetch(clone, { remote: 'origin' });
      check('workdir' in clone, 'Expected a worktree');
      await writeFile(join(clone.workdir, 'b.txt'), 'pushed\n');
      await tg.add(clone, ['b.txt']);
      await tg.configSet(clone, 'user.name', 'T');
      await tg.configSet(clone, 'user.email', 't@example.com');
      await tg.commit(clone, { message: 'push' });
      await tg.push(clone, { remote: 'origin', refspec: 'HEAD:refs/heads/pushed' });
      const after = await tg.lsRemote(git, url(bare));
      check(
        after.refs.some((r) => r.name === 'refs/heads/pushed'),
        'the pushed branch is listed',
      );
    },
  },
  {
    name: 'aborts a clone, a fetch and a push while the server has not answered',
    timeout: 90_000,
    async run(server, runtime) {
      const { tempDir, url, git, stalled, abortWhenStalled, bareRepository, checkNoLeftovers } =
        tools(server, runtime);
      const small = bareRepository('origin-base', { 'a.txt': 'x\n' });
      const stall = bareRepository('stall', { 'a.txt': 'x\n' });
      const clone = await tg.clone(git, url(small), join(tempDir, 'origin-base-clone'));
      await tg.remoteAdd(clone, 'stall', url(stall));
      const dest = join(tempDir, 'stall-clone');
      const runs: [string, (signal: AbortSignal) => Promise<unknown>][] = [
        ['clone', (signal) => tg.clone(git, url(stall), dest, { signal })],
        ['fetch', (signal) => tg.fetch(clone, { remote: 'stall', signal })],
        [
          'push',
          (signal) => tg.push(clone, { remote: 'stall', refspec: 'HEAD:refs/heads/x', signal }),
        ],
      ];
      for (const [name, run] of runs) {
        const controller = new AbortController();
        const before = stalled();
        const waiting = abortWhenStalled(controller, before);
        const error = await rejection(() => run(controller.signal));
        const settled = Date.now();
        const { count, abortedAt } = await waiting;
        checkError(error, 'Aborted');
        check(count > before, `${name}: the server had not started the command`);
        check(settled - abortedAt < 10_000, `${name}: the abort settled late`);
        await checkNoLeftovers();
      }
      check(!existsSync(dest), 'the aborted clone left its directory');
    },
  },
  {
    name: 'aborts a clone while data flows, and clones again afterwards',
    timeout: 120_000,
    async run(server, runtime) {
      const { tempDir, url, git, bareRepository, checkNoLeftovers } = tools(server, runtime);
      const big = bareRepository('big', { 'data.bin': randomBytes(48 * 1024 * 1024) });
      const dest = join(tempDir, 'big-clone');
      const controller = new AbortController();
      let received = false;
      const error = await rejection(() =>
        tg.clone(git, url(big), dest, {
          signal: controller.signal,
          onProgress: (progress) => {
            if (progress.phase === 'Receiving objects' && !received) {
              received = true;
              controller.abort();
            }
          },
        }),
      );
      checkError(error, 'Aborted');
      check(received, 'no progress was reported before the clone ended');
      check(!existsSync(dest), 'the aborted clone left its directory');
      await checkNoLeftovers();
      await tg.clone(git, url(big), dest);
    },
  },
  {
    name: 'leaves a shared connection running after an abort, and uses it again',
    timeout: 60_000,
    async run(server, runtime) {
      const { tempDir, port, url, stalled, abortWhenStalled, bareRepository, context, sshCommand } =
        tools(server, runtime);
      // A socket path may not exceed 104 bytes on macOS.
      const controlDir = await mkdtemp('/tmp/tgcm-');
      const control = `${controlDir}/%C`;
      const shared = context(
        sshCommand([
          '-o ControlMaster=auto',
          `-o ControlPath=${shellQuote(control)}`,
          '-o ControlPersist=60',
        ]),
      );
      const master = (operation: string) =>
        execFileSync(
          'ssh',
          ['-o', `ControlPath=${control}`, '-p', String(port), '-O', operation, '127.0.0.1'],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
        );
      try {
        const small = bareRepository('shared', { 'a.txt': 'shared\n' });
        const stall = bareRepository('shared-stall', { 'a.txt': 'x\n' });
        const clone = await tg.clone(shared, url(small), join(tempDir, 'shared-clone'));
        await tg.remoteAdd(clone, 'stall', url(stall));
        const controller = new AbortController();
        const before = stalled();
        const waiting = abortWhenStalled(controller, before);
        const error = await rejection(() =>
          tg.fetch(clone, { remote: 'stall', signal: controller.signal }),
        );
        checkError(error, 'Aborted');
        check((await waiting).count > before, 'the server had not started the command');
        master('check');
        await tg.fetch(clone, { remote: 'origin' });
      } finally {
        try {
          master('exit');
        } catch {
          // No master was left.
        }
        await rm(controlDir, { recursive: true, force: true });
      }
    },
  },
  {
    name: 'classifies ssh failures',
    timeout: 60_000,
    async run(server, runtime) {
      const { tempDir, port, url, git, bareRepository, context, sshCommand, clientKey, user } =
        tools(server, runtime);
      const bare = bareRepository('errors', { 'a.txt': 'x\n' });
      const otherKey = join(tempDir, 'other_key');
      const otherHosts = join(tempDir, 'other_known_hosts');
      const otherPub = execFileSync('ssh-keygen', ['-y', '-f', otherKey], {
        encoding: 'utf8',
      }).trim();
      await writeFile(otherHosts, `[127.0.0.1]:${port} ${otherPub}\n`);
      const hostKey = await rejection(() =>
        tg.lsRemote(context(sshCommand([], clientKey, otherHosts)), url(bare)),
      );
      checkError(hostKey, 'NonZeroExit', 'unknown');
      check(!hostKey.isRetryable(), 'a changed host key is not retryable');
      const refused = await rejection(() =>
        tg.lsRemote(context(sshCommand([], otherKey)), url(bare)),
      );
      checkError(refused, 'NonZeroExit', 'auth');
      const closed = await freePort();
      const noServer = await rejection(() =>
        tg.lsRemote(git, `ssh://${user}@127.0.0.1:${closed}${bare}`),
      );
      checkError(noServer, 'NonZeroExit', 'network');
      const missing = await rejection(() =>
        tg.lsRemote(git, url(join(tempDir, 'no-such-repository.git'))),
      );
      check(
        /does not appear to be a git repository/.test(missing.context.stderr ?? ''),
        `stderr: ${missing.context.stderr}`,
      );
      checkError(missing, 'NonZeroExit', 'unknown');
      check(!missing.isRetryable(), 'a missing repository is not retryable');
    },
  },
];
