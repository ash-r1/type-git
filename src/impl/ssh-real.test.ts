/**
 * Transfers over a real OpenSSH client and server: an `sshd` started for the test on
 * 127.0.0.1, as the current user, with throw-away host and client keys. It checks that `clone`,
 * `fetch`, `push` and `lsRemote` work, that an abort while the server has not answered or while
 * data flows rejects with kind `Aborted` and leaves a shared connection (`ControlMaster`)
 * running, and how ssh's own failures (host key, refused key, refused connection) are classified.
 *
 * `sshd` is looked for at `TYPE_GIT_SSHD` and `/usr/sbin/sshd`. Without one the suite is skipped,
 * unless `TYPE_GIT_REQUIRE_SSHD=true`. On Windows (Git for Windows ships `ssh` but no `sshd`) it
 * runs only with `TYPE_GIT_SSHD` set to Windows' own OpenSSH server, `sshd.exe`, whose
 * machine-wide `DefaultShell` (registry key `HKLM\SOFTWARE\OpenSSH`) must be Git for Windows'
 * `sh.exe` with `DefaultShellCommandOption` `-c`, so that the forced command below runs in `sh`.
 * The server runs every command through `dispatch.sh` (a forced command in `authorized_keys`),
 * which puts Git's exec path first in `PATH` (sshd gives a session a fixed `PATH`) and never
 * answers for a repository whose path contains `stall`.
 */

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import { GitError, type GitErrorCategory } from '../core/types.js';

const WINDOWS: boolean = process.platform === 'win32';
const DRIVE_PATH = /^([A-Za-z]):\//;

function findSshd(): string | undefined {
  if (WINDOWS) {
    return process.env.TYPE_GIT_SSHD || undefined;
  }
  const candidates = [process.env.TYPE_GIT_SSHD, '/usr/sbin/sshd', '/usr/bin/sshd'];
  return candidates.find((path): path is string => path !== undefined && existsSync(path));
}

const SSHD: string | undefined = findSshd();
const SSH = 'ssh';
const SSH_KEYGEN = 'ssh-keygen';

if (process.env.TYPE_GIT_REQUIRE_SSHD === 'true' && !WINDOWS && SSHD === undefined) {
  throw new Error('TYPE_GIT_REQUIRE_SSHD=true but no sshd was found: set TYPE_GIT_SSHD');
}

/** A path as the server's shell and Git's ssh URL take it: `/c/Users/...` on Windows. */
function posixPath(path: string): string {
  const forward = path.replaceAll('\\', '/');
  const drive = DRIVE_PATH.exec(forward);
  return drive ? `/${drive[1]?.toLowerCase()}/${forward.slice(3)}` : forward;
}

/** A path as `sshd` takes it: Windows' `sshd.exe` wants `C:/...`, not `/c/...`. */
function serverPath(path: string): string {
  return WINDOWS ? path.replaceAll('\\', '/') : path;
}

/** Quotes a path for the shell Git runs `GIT_SSH_COMMAND` with. */
function shellQuote(value: string): string {
  return `'${value.replaceAll('\\', '/').replaceAll("'", "'\\''")}'`;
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

async function rejection(run: () => Promise<unknown>): Promise<GitError> {
  const error = await run().then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(GitError);
  return error as GitError;
}

function expectCategory(error: GitError, category: GitErrorCategory): void {
  expect(error.category, `stderr: ${error.context.stderr}`).toBe(category);
}

describe.skipIf(SSHD === undefined).sequential('transfers over a real OpenSSH server', () => {
  let tempDir: string;
  let sshd: ChildProcess | undefined;
  let sshdLog = '';
  let port: number;
  let base: string;
  let clientKey: string;
  let knownHosts: string;
  let git: GitContext;
  let stallPids: string;

  /** How many stalled server commands have started so far (see `dispatch.sh`). */
  function stalled(): number {
    return existsSync(stallPids)
      ? readFileSync(stallPids, 'utf8').split('\n').filter(Boolean).length
      : 0;
  }

  /**
   * Aborts `controller` once the server has started one more stalled command than `before`, so
   * that the abort lands while the ssh connection is up and the server has not answered (or after
   * 20 seconds). Returns when it aborted and how many stalled commands had started by then.
   */
  async function abortWhenStalled(
    controller: AbortController,
    before: number,
  ): Promise<{ at: number; stalled: number }> {
    const deadline = Date.now() + 20_000;
    while (stalled() <= before && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const count = stalled();
    controller.abort();
    return { at: Date.now(), stalled: count };
  }

  /** `GIT_SSH_COMMAND` for the test's client key and known hosts, plus `extra` options. */
  function sshCommand(extra: string[] = [], key = clientKey, hosts = knownHosts): string {
    return [
      shellQuote(SSH),
      '-i',
      shellQuote(key),
      '-o IdentitiesOnly=yes -o BatchMode=yes',
      `-o UserKnownHostsFile=${shellQuote(hosts)}`,
      ...extra,
    ].join(' ');
  }

  function context(command = sshCommand()): GitContext {
    return {
      runtime: createNodeAdapters(),
      home: join(tempDir, 'home'),
      env: { GIT_SSH_COMMAND: command, GIT_SSH_VARIANT: 'ssh', GIT_TERMINAL_PROMPT: '0' },
    };
  }

  /** Commits `files` (name to content) in a new repository and makes a bare copy of it. */
  function bareRepository(name: string, files: Record<string, Uint8Array | string>): string {
    const work = join(tempDir, `${name}-work`);
    const bare = join(tempDir, `${name}.git`);
    // `init -b` arrived in Git 2.28; the legacy job runs Git 2.25.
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

  function url(bare: string): string {
    return `${base}${posixPath(bare)}`;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-ssh-real-'));
    await mkdir(join(tempDir, 'home'));
    const hostKey = join(tempDir, 'host_key');
    clientKey = join(tempDir, 'client_key');
    knownHosts = join(tempDir, 'known_hosts');
    for (const key of [hostKey, clientKey, join(tempDir, 'other_key')]) {
      execFileSync(SSH_KEYGEN, ['-q', '-t', 'ed25519', '-N', '', '-f', key]);
    }
    const execPath = posixPath(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim());
    const dispatch = join(tempDir, 'dispatch.sh');
    stallPids = join(tempDir, 'stall.pids');
    await writeFile(
      dispatch,
      '#!/bin/sh\n' +
        `PATH=${shellQuote(execPath)}:$PATH; export PATH\n` +
        `case "$SSH_ORIGINAL_COMMAND" in *stall*) echo $$ >> ${shellQuote(posixPath(stallPids))}; exec sleep 60 ;; esac\n` +
        'eval "exec $SSH_ORIGINAL_COMMAND"\n',
    );
    await chmod(dispatch, 0o755);
    const clientPub = execFileSync(SSH_KEYGEN, ['-y', '-f', clientKey], {
      encoding: 'utf8',
    }).trim();
    await writeFile(
      join(tempDir, 'authorized_keys'),
      `command="${posixPath(dispatch)}",no-pty,no-port-forwarding ${clientPub}\n`,
    );
    port = await freePort();
    const config = join(tempDir, 'sshd_config');
    await writeFile(
      config,
      [
        `Port ${port}`,
        'ListenAddress 127.0.0.1',
        `HostKey ${serverPath(hostKey)}`,
        `PidFile ${serverPath(join(tempDir, 'sshd.pid'))}`,
        `AuthorizedKeysFile ${serverPath(join(tempDir, 'authorized_keys'))}`,
        'StrictModes no',
        'PasswordAuthentication no',
        'KbdInteractiveAuthentication no',
        'MaxStartups 50',
        '',
      ].join('\n'),
    );
    sshd = spawn(SSHD as string, ['-D', '-e', '-f', serverPath(config)], { stdio: 'pipe' });
    sshd.stderr?.on('data', (data: Buffer) => {
      sshdLog += data.toString();
    });
    for (let i = 0; i < 100 && sshd.exitCode === null && !(await accepts(port)); i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (sshd.exitCode !== null || !(await accepts(port))) {
      throw new Error(`sshd did not start (exit code ${sshd.exitCode}):\n${sshdLog}`);
    }
    const hostPub = execFileSync(SSH_KEYGEN, ['-y', '-f', hostKey], { encoding: 'utf8' }).trim();
    await writeFile(knownHosts, `[127.0.0.1]:${port} ${hostPub}\n`);
    base = `ssh://${userInfo().username}@127.0.0.1:${port}`;
    git = context();
  }, 60_000);

  afterAll(async () => {
    sshd?.kill();
    // The server keeps running a command its client left (here `sleep`); end those it started.
    if (stallPids !== undefined && existsSync(stallPids)) {
      const pids = readFileSync(stallPids, 'utf8').split('\n').filter(Boolean).join(' ');
      try {
        execFileSync('sh', ['-c', `kill ${pids}`]);
      } catch {
        // Already gone.
      }
    }
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true, maxRetries: 5 });
    }
  });

  it('clones, fetches, pushes and lists refs', async () => {
    const bare = bareRepository('small', { 'a.txt': 'hello\n' });
    const refs = await tg.lsRemote(git, url(bare)).catch((e: unknown) => {
      throw new Error(`${String(e)}\nsshd: ${sshdLog}`);
    });
    expect(refs.refs.map((r) => r.name)).toContain('refs/heads/main');
    const clone = await tg.clone(git, url(bare), join(tempDir, 'small-clone'));
    await tg.fetch(clone, { remote: 'origin' });
    if (!('workdir' in clone)) {
      throw new Error('Expected a worktree');
    }
    await writeFile(join(clone.workdir, 'b.txt'), 'pushed\n');
    await tg.add(clone, ['b.txt']);
    await tg.configSet(clone, 'user.name', 'T');
    await tg.configSet(clone, 'user.email', 't@example.com');
    await tg.commit(clone, { message: 'push' });
    await tg.push(clone, { remote: 'origin', refspec: 'HEAD:refs/heads/pushed' });
    const after = await tg.lsRemote(git, url(bare));
    expect(after.refs.map((r) => r.name)).toContain('refs/heads/pushed');
  }, 60_000);

  it('aborts a clone while the server has not answered', async () => {
    const stall = bareRepository('stall', { 'a.txt': 'x\n' });
    const dest = join(tempDir, 'stall-clone');
    const controller = new AbortController();
    const before = stalled();
    const waiting = abortWhenStalled(controller, before);
    const error = await rejection(() =>
      tg.clone(git, url(stall), dest, { signal: controller.signal }),
    );
    const settled = Date.now();
    const abort = await waiting;
    expect(error.kind).toBe('Aborted');
    expect(abort.stalled).toBeGreaterThan(before);
    expect(settled - abort.at).toBeLessThan(10_000);
    expect(existsSync(dest)).toBe(false);
  }, 60_000);

  it('aborts a clone while data flows, and clones again afterwards', async () => {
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
    expect(error.kind).toBe('Aborted');
    expect(received).toBe(true);
    expect(existsSync(dest)).toBe(false);
    await tg.clone(git, url(big), dest);
  }, 120_000);

  // Not tried with Git for Windows' ssh, whose ControlPath would need a Unix domain socket.
  it.skipIf(WINDOWS)(
    'leaves a shared connection running after an abort, and uses it again',
    async () => {
      // A socket path may not exceed 104 bytes on macOS, which the temporary directory there
      // (under /var/folders) plus `%C` (40 characters) would.
      const controlDir = await mkdtemp('/tmp/tgcm-');
      const control = `${controlDir}/%C`;
      const shared = context(
        sshCommand([
          '-o ControlMaster=auto',
          `-o ControlPath=${shellQuote(control)}`,
          '-o ControlPersist=60',
        ]),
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
        const abort = await waiting;
        expect(error.kind).toBe('Aborted');
        expect(abort.stalled).toBeGreaterThan(before);
        const check = () =>
          execFileSync(
            SSH,
            ['-o', `ControlPath=${control}`, '-p', String(port), '-O', 'check', '127.0.0.1'],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
          );
        expect(() => check()).not.toThrow();
        await tg.fetch(clone, { remote: 'origin' });
      } finally {
        try {
          execFileSync(
            SSH,
            ['-o', `ControlPath=${control}`, '-p', String(port), '-O', 'exit', '127.0.0.1'],
            { stdio: 'ignore' },
          );
        } catch {
          // No master was left.
        }
        await rm(controlDir, { recursive: true, force: true });
      }
    },
    60_000,
  );

  it('classifies ssh failures', async () => {
    const bare = bareRepository('errors', { 'a.txt': 'x\n' });
    // A host key other than the server's.
    const otherHosts = join(tempDir, 'other_known_hosts');
    const otherPub = execFileSync(SSH_KEYGEN, ['-y', '-f', join(tempDir, 'other_key')], {
      encoding: 'utf8',
    }).trim();
    await writeFile(otherHosts, `[127.0.0.1]:${port} ${otherPub}\n`);
    const hostKey = await rejection(() =>
      tg.lsRemote(context(sshCommand([], clientKey, otherHosts)), url(bare)),
    );
    expectCategory(hostKey, 'unknown');
    expect(hostKey.isRetryable()).toBe(false);
    // A client key the server does not accept.
    const refused = await rejection(() =>
      tg.lsRemote(context(sshCommand([], join(tempDir, 'other_key'))), url(bare)),
    );
    expectCategory(refused, 'auth');
    // Nothing listening.
    const closed = await freePort();
    const noServer = await rejection(() =>
      tg.lsRemote(git, `ssh://${userInfo().username}@127.0.0.1:${closed}${posixPath(bare)}`),
    );
    expectCategory(noServer, 'network');
    // A repository the server does not have: Git's own message, then "Could not read from remote
    // repository", which alone would read as a network failure.
    const missing = await rejection(() =>
      tg.lsRemote(git, url(join(tempDir, 'no-such-repository.git'))),
    );
    expect(missing.context.stderr).toMatch(/does not appear to be a git repository/);
    expectCategory(missing, 'unknown');
    expect(missing.isRetryable()).toBe(false);
  }, 60_000);
});
