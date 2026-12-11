/**
 * Credential and system-config options of `open()` against real Git and a local smart-HTTP
 * server that requires Basic authentication.
 */

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NodeExecAdapter } from '../adapters/node/exec.js';
import { NodeFsAdapter } from '../adapters/node/fs.js';
import type { ExecAdapter, SpawnOptions, StreamHandler } from '../core/adapters.js';
import type { Git } from '../core/git.js';
import { type CredentialConfig, GitArgumentError, GitError } from '../core/types.js';
import { createGit } from './git-impl.js';

const USE_LEGACY_VERSION = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';

const USER = 'alice';
const PASSWORD = 's3cret';
const BASIC = `Basic ${Buffer.from(`${USER}:${PASSWORD}`).toString('base64')}`;

const IDENTITY: Record<string, string> = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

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

/** A credential helper that answers `get` with the server's account. */
const HELPER = `!f() { test "$1" = get && echo username=${USER} && echo password=${PASSWORD}; }; f`;

describe('open() credential options against real Git', () => {
  const spawned: SpawnOptions[] = [];
  const sockets = new Set<Socket>();
  const packProcesses = new Set<ChildProcess>();
  let tempDir: string;
  let git: Git;
  let server: Server;
  let url: string;
  let clientCount = 0;

  /** Smart HTTP (protocol v0) for one bare repository, behind Basic authentication. */
  function serve(sourceRepo: string, req: IncomingMessage, res: ServerResponse): void {
    if (req.headers.authorization !== BASIC) {
      req.resume();
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="test"' });
      res.end('unauthorized\n');
      return;
    }
    if (req.method === 'GET') {
      const refs = execFileSync('git', [
        'upload-pack',
        '--stateless-rpc',
        '--advertise-refs',
        sourceRepo,
      ]);
      res.writeHead(200, {
        'Content-Type': 'application/x-git-upload-pack-advertisement',
        'Cache-Control': 'no-cache',
      });
      res.end(Buffer.concat([Buffer.from('001e# service=git-upload-pack\n0000'), refs]));
      return;
    }
    // Git gzips larger pack requests; these single-want fetches stay below that size.
    const pack = spawn('git', ['upload-pack', '--stateless-rpc', sourceRepo]);
    packProcesses.add(pack);
    pack.on('error', () => res.destroy());
    pack.stdin.on('error', () => undefined);
    req.on('error', () => pack.kill());
    pack.on('close', () => packProcesses.delete(pack));
    res.writeHead(200, { 'Content-Type': 'application/x-git-upload-pack-result' });
    req.pipe(pack.stdin);
    pack.stdout.pipe(res);
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-credential-options-'));
    const home = join(tempDir, 'home');
    await mkdir(home);
    const inner = new NodeExecAdapter();
    const exec: ExecAdapter = {
      getCapabilities: () => inner.getCapabilities(),
      spawn: (options: SpawnOptions, handlers?: StreamHandler) => {
        spawned.push(options);
        return inner.spawn(options, handlers);
      },
    };
    git = await createGit({
      adapters: { exec, fs: new NodeFsAdapter() },
      home,
      // A proxy would answer instead of the local server, and a prompt would hang.
      inheritEnv: { remove: PROXY_VARIABLES },
      // System helpers (osxkeychain, Git Credential Manager) would run first and store the
      // test account; GIT_CONFIG_NOSYSTEM keeps them out.
      env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' },
      useLegacyVersion: USE_LEGACY_VERSION,
    });

    const sourceRepo = join(tempDir, 'source.git');
    execFileSync('git', ['init', '-q', '--bare', sourceRepo]);
    const tree = execFileSync('git', ['--git-dir', sourceRepo, 'mktree'], { input: '' })
      .toString()
      .trim();
    const commit = execFileSync(
      'git',
      ['--git-dir', sourceRepo, 'commit-tree', tree, '-m', 'initial'],
      { env: { ...process.env, ...IDENTITY } },
    )
      .toString()
      .trim();
    execFileSync('git', ['--git-dir', sourceRepo, 'update-ref', 'refs/heads/main', commit]);

    server = createServer((req, res) => serve(sourceRepo, req, res));
    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    url = `${base}/repo.git`;
  });

  afterAll(async () => {
    for (const socket of sockets) {
      socket.destroy();
    }
    for (const pack of packProcesses) {
      pack.kill();
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(tempDir, { recursive: true, force: true });
  });

  /** A new repository whose `origin` is the authenticated server. */
  async function client(remote = url): Promise<string> {
    clientCount += 1;
    const path = join(tempDir, `client-${clientCount}`);
    const env = { ...process.env, HOME: join(tempDir, 'home'), GIT_CONFIG_NOSYSTEM: '1' };
    execFileSync('git', ['init', '-q', path], { env });
    execFileSync('git', ['-C', path, 'remote', 'add', 'origin', remote], { env });
    return path;
  }

  async function fetchError(fetch: Promise<void>): Promise<GitError> {
    const error = await fetch.then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return error as GitError;
  }

  it('fails as an authentication error without credentials', async () => {
    const repo = await git.open(await client());
    const error = await fetchError(repo.fetch({ remote: 'origin' }));
    expect(error.needsAuthentication(), error.context.stderr).toBe(true);
  });

  it('authenticates through credential.helper and through credentialHelper', async () => {
    for (const options of [{ credential: { helper: HELPER } }, { credentialHelper: HELPER }]) {
      const path = await client();
      const repo = await git.open(path, options);
      await repo.fetch({ remote: 'origin' });
      expect(execFileSync('git', ['-C', path, 'rev-parse', 'origin/main']).toString()).toMatch(
        /^[0-9a-f]{40}/,
      );
      expect(spawned.at(-1)?.argv).toContain(`credential.helper=${HELPER}`);
    }
  });

  it('reports a helper that answers with the wrong password as an authentication error', async () => {
    const wrong = HELPER.replace(PASSWORD, 'wrong');
    const repo = await git.open(await client(), { credentialHelper: wrong });
    const error = await fetchError(repo.fetch({ remote: 'origin' }));
    expect(error.needsAuthentication(), error.context.stderr).toBe(true);
  });

  // GIT_ASKPASS names a program; a shell script runs only where Git can execute it directly.
  it.skipIf(process.platform === 'win32')('authenticates through GIT_ASKPASS in env', async () => {
    const askpass = join(tempDir, 'askpass.sh');
    await writeFile(
      askpass,
      `#!/bin/sh\ncase "$1" in Username*) echo ${USER};; *) echo ${PASSWORD};; esac\n`,
    );
    await chmod(askpass, 0o755);
    const repo = await git.open(await client(), { env: { GIT_ASKPASS: askpass } });
    await repo.fetch({ remote: 'origin' });
  });

  it('passes credential.username and clears helpers with an empty helper', async () => {
    const path = await client();
    // The username comes from config, so the helper must answer only the password.
    const passwordOnly = `!f() { test "$1" = get && echo password=${PASSWORD}; }; f`;
    const repo = await git.open(path, { credential: { helper: passwordOnly, username: USER } });
    await repo.fetch({ remote: 'origin' });
    expect(spawned.at(-1)?.argv).toContain(`credential.username=${USER}`);

    const cleared = await git.open(path, { credentialHelper: '' });
    await cleared.status();
    expect(spawned.at(-1)?.argv).toContain('credential.helper=');
    await expect(git.open(path, { credential: { username: 'a\nb' } })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('sets GIT_CONFIG_NOSYSTEM with ignoreSystemConfig', async () => {
    const path = await client();
    const repo = await git.open(path, { ignoreSystemConfig: true, env: { TYPE_GIT_PROBE: '1' } });
    await repo.status();
    expect(spawned.at(-1)?.env).toMatchObject({ GIT_CONFIG_NOSYSTEM: '1', TYPE_GIT_PROBE: '1' });
    await expect(
      git.open(path, { ignoreSystemConfig: 'yes' as unknown as boolean }),
    ).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('refuses credential fields it does not implement', async () => {
    const path = await client();
    const unsupported: CredentialConfig[] = [
      { provider: async () => ({ username: USER, password: PASSWORD }) },
      { password: PASSWORD },
      { token: PASSWORD },
      { helper: HELPER, fallback: { helper: HELPER } },
      { helper: HELPER, onAuthFailure: () => undefined },
    ];
    for (const credential of unsupported) {
      await expect(git.open(path, { credential })).rejects.toBeInstanceOf(GitArgumentError);
    }
    await expect(
      git.open(path, { credentialHelper: 'store', credential: { helper: HELPER } }),
    ).rejects.toThrow(/name different helpers/);
    // The same helper named twice is accepted.
    await git.open(path, { credentialHelper: HELPER, credential: { helper: HELPER } });
  });
});
