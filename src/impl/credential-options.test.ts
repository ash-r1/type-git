/**
 * Credential and system-config options of `openRepo()` against real Git and a local smart-HTTP
 * server that requires Basic authentication.
 */

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { lacksGitFeature } from '../../test/support/git-features.js';
import { currentNodeRuntime, SocketCredentialBridge } from '../adapters/credential-bridge.js';
import { NodeExecAdapter } from '../adapters/node/exec.js';
import { NodeFsAdapter } from '../adapters/node/fs.js';
import type { ExecAdapter, SpawnOptions, StreamHandler } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import {
  type Credential,
  type CredentialConfig,
  type CredentialRequest,
  GitArgumentError,
  GitError,
} from '../core/types.js';

const USER = 'alice';
const PASSWORD = 's3cret';
const BASIC = `Basic ${Buffer.from(`${USER}:${PASSWORD}`).toString('base64')}`;
/** An access token that the server also accepts as `Authorization: Bearer <token>` */
const BEARER_TOKEN = 'bearer-token';

/** The version of the `git` on `PATH`, as [major, minor] */
function gitVersion(): [number, number] {
  const [major = 0, minor = 0] = (execFileSync('git', ['--version']).toString().match(/\d+/g) ?? [])
    .slice(0, 2)
    .map(Number);
  return [major, minor];
}

/** Whether the `git` on `PATH` is `major.minor` or later */
function gitAtLeast(major: number, minor: number): boolean {
  const [actualMajor, actualMinor] = gitVersion();
  return actualMajor > major || (actualMajor === major && actualMinor >= minor);
}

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

/** An LFS object on the server, and the pointer that names it. */
const LFS_CONTENT = 'large file content\n';
const LFS_OID = createHash('sha256').update(LFS_CONTENT).digest('hex');
const LFS_POINTER = `version https://git-lfs.github.com/spec/v1\noid sha256:${LFS_OID}\nsize ${LFS_CONTENT.length}\n`;

/** A credential helper that answers `get` with the server's account. */
const HELPER = `!f() { test "$1" = get && echo username=${USER} && echo password=${PASSWORD}; }; f`;

const NO_HTTP = lacksGitFeature('http', 'the credential checks over HTTP');
/** A test that talks HTTP to the local server. */
const httpIt = it.skipIf(NO_HTTP);

describe('openRepo() credential options against real Git', () => {
  const spawned: SpawnOptions[] = [];
  const sockets = new Set<Socket>();
  const packProcesses = new Set<ChildProcess>();
  let tempDir: string;
  let git: GitContext;
  /** A context whose adapters answer credential requests from JavaScript */
  let bridged: GitContext;
  let server: Server;
  let url: string;
  let clientCount = 0;
  /** Request paths that the server refused for lack of credentials */
  const refusedRequests: string[] = [];
  /** Every `Authorization` header the server received */
  const authorizations: string[] = [];

  /** Smart HTTP (protocol v0) for one bare repository, behind Basic authentication. */
  function serve(sourceRepo: string, req: IncomingMessage, res: ServerResponse): void {
    // The LFS object itself is served without authentication: the batch response names it.
    if (req.method === 'GET' && req.url === `/lfs-data/${LFS_OID}`) {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      res.end(LFS_CONTENT);
      return;
    }
    if (req.headers.authorization !== undefined) {
      authorizations.push(req.headers.authorization);
    }
    if (
      req.headers.authorization !== BASIC &&
      req.headers.authorization !== `Bearer ${BEARER_TOKEN}`
    ) {
      refusedRequests.push(req.url ?? '');
      req.resume();
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="test"' });
      res.end('unauthorized\n');
      return;
    }
    if (req.method === 'POST' && req.url === '/lfs/objects/batch') {
      req.resume();
      const base = `http://${req.headers.host}`;
      res.writeHead(200, { 'Content-Type': 'application/vnd.git-lfs+json' });
      res.end(
        JSON.stringify({
          transfer: 'basic',
          objects: [
            {
              oid: LFS_OID,
              size: LFS_CONTENT.length,
              actions: { download: { href: `${base}/lfs-data/${LFS_OID}` } },
            },
          ],
        }),
      );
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

  const recording: ExecAdapter = {
    getCapabilities: () => new NodeExecAdapter().getCapabilities(),
    spawn: (options: SpawnOptions, handlers?: StreamHandler) => {
      spawned.push(options);
      return new NodeExecAdapter().spawn(options, handlers);
    },
  };

  /** A context with the credential bridge, and `credential` for every command. */
  function bridgedGit(credential?: CredentialConfig): GitContext {
    return {
      runtime: {
        exec: recording,
        fs: new NodeFsAdapter(),
        credential: new SocketCredentialBridge({ executable: process.execPath, evalArgs: ['-e'] }),
      },
      home: join(tempDir, 'home'),
      inheritEnv: { remove: PROXY_VARIABLES },
      env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' },
      ...(credential !== undefined ? { credential } : {}),
    };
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
    git = {
      runtime: { exec, fs: new NodeFsAdapter() },
      home,
      // A proxy would answer instead of the local server, and a prompt would hang.
      inheritEnv: { remove: PROXY_VARIABLES },
      // System helpers (osxkeychain, Git Credential Manager) would run first and store the
      // test account; GIT_CONFIG_NOSYSTEM keeps them out.
      env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' },
    };
    bridged = bridgedGit();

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
    // Branch `lfs`: a file stored in Git LFS on the same server.
    const blob = (content: string): string =>
      execFileSync('git', ['--git-dir', sourceRepo, 'hash-object', '-w', '--stdin'], {
        input: content,
      })
        .toString()
        .trim();
    const lfsTree = execFileSync('git', ['--git-dir', sourceRepo, 'mktree'], {
      input:
        `100644 blob ${blob('*.bin filter=lfs diff=lfs merge=lfs -text\n')}\t.gitattributes\n` +
        `100644 blob ${blob(LFS_POINTER)}\tlarge.bin\n`,
    })
      .toString()
      .trim();
    const lfsCommit = execFileSync(
      'git',
      ['--git-dir', sourceRepo, 'commit-tree', lfsTree, '-m', 'lfs'],
      { env: { ...process.env, ...IDENTITY } },
    )
      .toString()
      .trim();
    execFileSync('git', ['--git-dir', sourceRepo, 'update-ref', 'refs/heads/lfs', lfsCommit]);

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
    try {
      // Set up only when beforeAll got that far.
      if ((server as Server | undefined) !== undefined) {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      if ((tempDir as string | undefined) !== undefined) {
        await rm(tempDir, { recursive: true, force: true });
      }
    }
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

  httpIt('fails as an authentication error without credentials', async () => {
    const repo = await tg.openRepo(git, await client());
    const error = await fetchError(tg.fetch(repo, { remote: 'origin' }));
    expect(error.needsAuthentication(), error.context.stderr).toBe(true);
  });

  httpIt('authenticates through credential.helper and through credentialHelper', async () => {
    for (const options of [{ credential: { helper: HELPER } }, { credentialHelper: HELPER }]) {
      const path = await client();
      const repo = await tg.openRepo(git, path, options);
      await tg.fetch(repo, { remote: 'origin' });
      expect(execFileSync('git', ['-C', path, 'rev-parse', 'origin/main']).toString()).toMatch(
        /^[0-9a-f]{40}/,
      );
      expect(spawned.at(-1)?.argv).toContain(`credential.helper=${HELPER}`);
    }
  });

  // A helper program prepared outside type-git: `helper: 'custom'` runs `git-credential-custom`,
  // found in the directory of `helperPath`. A shell script runs only where Git can execute it.
  it.skipIf(process.platform === 'win32' || NO_HTTP)(
    'authenticates through an external helper program named with helperPath',
    async () => {
      const bin = join(tempDir, 'external-helper-bin');
      await mkdir(bin, { recursive: true });
      const program = join(bin, 'git-credential-custom');
      await writeFile(
        program,
        `#!/bin/sh\ntest "$1" = get && echo username=${USER} && echo password=${PASSWORD}\nexit 0\n`,
      );
      await chmod(program, 0o755);
      const credential = { helper: 'custom', helperPath: program };
      const repo = await tg.openRepo(git, await client(), { credential });
      await tg.fetch(repo, { remote: 'origin' });
      expect(spawned.at(-1)?.argv).toContain('credential.helper=custom');
      // The same on the context, for clone.
      const withHelper = bridgedGit(credential);
      clientCount += 1;
      const target = join(tempDir, `clone-${clientCount}`);
      await tg.clone(withHelper, url, target);
    },
  );

  httpIt(
    'reports a helper that answers with the wrong password as an authentication error',
    async () => {
      const wrong = HELPER.replace(PASSWORD, 'wrong');
      const repo = await tg.openRepo(git, await client(), { credentialHelper: wrong });
      const error = await fetchError(tg.fetch(repo, { remote: 'origin' }));
      expect(error.needsAuthentication(), error.context.stderr).toBe(true);
    },
  );

  // GIT_ASKPASS names a program. Git for Windows runs a script through the interpreter its `#!`
  // line names, as it does for hooks.
  httpIt('authenticates through GIT_ASKPASS in env', async () => {
    const askpass = join(tempDir, 'askpass.sh');
    await writeFile(
      askpass,
      `#!/bin/sh\ncase "$1" in Username*) echo ${USER};; *) echo ${PASSWORD};; esac\n`,
    );
    await chmod(askpass, 0o755);
    const repo = await tg.openRepo(git, await client(), { env: { GIT_ASKPASS: askpass } });
    await tg.fetch(repo, { remote: 'origin' });
  });

  httpIt('passes credential.username and clears helpers with an empty helper', async () => {
    const path = await client();
    // The username comes from config, so the helper must answer only the password.
    const passwordOnly = `!f() { test "$1" = get && echo password=${PASSWORD}; }; f`;
    const repo = await tg.openRepo(git, path, {
      credential: { helper: passwordOnly, username: USER },
    });
    await tg.fetch(repo, { remote: 'origin' });
    expect(spawned.at(-1)?.argv).toContain(`credential.username=${USER}`);

    const cleared = await tg.openRepo(git, path, { credentialHelper: '' });
    await tg.status(cleared);
    expect(spawned.at(-1)?.argv).toContain('credential.helper=');
    await expect(
      tg.openRepo(git, path, { credential: { username: 'a\nb' } }),
    ).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('sets GIT_CONFIG_NOSYSTEM with ignoreSystemConfig', async () => {
    const path = await client();
    // `'0'` here (the context env sets `'1'`) shows that the option sets the value itself.
    const repo = await tg.openRepo(git, path, {
      ignoreSystemConfig: true,
      env: { TYPE_GIT_PROBE: '1', GIT_CONFIG_NOSYSTEM: '0' },
    });
    await tg.status(repo);
    expect(spawned.at(-1)?.env).toMatchObject({ GIT_CONFIG_NOSYSTEM: '1', TYPE_GIT_PROBE: '1' });
    await expect(
      tg.openRepo(git, path, { ignoreSystemConfig: 'yes' as unknown as boolean }),
    ).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('refuses two different helpers', async () => {
    const path = await client();
    await expect(
      tg.openRepo(git, path, { credentialHelper: 'store', credential: { helper: HELPER } }),
    ).rejects.toThrow(/name different helpers/);
    // The same helper named twice is accepted.
    await tg.openRepo(git, path, { credentialHelper: HELPER, credential: { helper: HELPER } });
  });
  describe('credentials that type-git answers itself', () => {
    httpIt('authenticates through a provider, without the secret on the command line', async () => {
      const requests: CredentialRequest[] = [];
      let signalAborted: boolean | undefined;
      const repo = await tg.openRepo(bridged, await client(), {
        credential: {
          provider: (request, { signal }) => {
            requests.push(request);
            signalAborted = signal.aborted;
            return Promise.resolve({ username: USER, password: PASSWORD });
          },
        },
      });
      await tg.fetch(repo, { remote: 'origin' });
      const port = (server.address() as AddressInfo).port;
      expect(requests[0]).toMatchObject({ protocol: 'http', host: `127.0.0.1:${port}` });
      expect(signalAborted).toBe(false);
      const last = spawned.at(-1);
      expect(last?.argv).toContain('credential.helper=');
      expect(last?.argv.some((word) => word.startsWith('credential.helper=!cd / && '))).toBe(true);
      expect(last?.argv.some((word) => word.includes(PASSWORD))).toBe(false);
      expect(last?.env).toHaveProperty('TYPE_GIT_CREDENTIAL_TOKEN');
    });

    httpIt('answers Git LFS through the same helper', async () => {
      const hosts: string[] = [];
      const path = await client();
      const repo = await tg.openRepo(bridged, path, {
        credential: {
          provider: (request) => {
            hosts.push(`${request.protocol}://${request.host}`);
            return { username: USER, password: PASSWORD };
          },
        },
      });
      await tg.fetch(repo, { remote: 'origin', refspec: 'lfs:refs/remotes/origin/lfs' });
      const env = { ...process.env, GIT_LFS_SKIP_SMUDGE: '1', HOME: join(tempDir, 'home') };
      execFileSync('git', ['-C', path, 'config', 'lfs.url', url.replace('/repo.git', '/lfs')], {
        env,
      });
      execFileSync('git', ['-C', path, 'checkout', '-q', '-b', 'lfs', 'origin/lfs'], { env });
      const before = refusedRequests.length;
      hosts.length = 0;
      await tg.lfsFetch(repo);
      // git-lfs asked the server without credentials, was refused, then asked Git for them.
      expect(refusedRequests.slice(before)).toContain('/lfs/objects/batch');
      expect(hosts.length).toBeGreaterThan(0);
      const object = join(path, '.git', 'lfs', 'objects', LFS_OID.slice(0, 2), LFS_OID.slice(2, 4));
      expect(existsSync(join(object, LFS_OID))).toBe(true);
    });

    httpIt('sends a static password or token', async () => {
      for (const credential of [
        { username: USER, password: PASSWORD },
        { username: USER, token: PASSWORD },
      ]) {
        const repo = await tg.openRepo(bridged, await client(), { credential });
        await tg.fetch(repo, { remote: 'origin' });
      }
      // Without `username`, the user name Git already knows (from the URL) is used. Asked
      // through `git credential fill`, because Git 2.25 fetches from a URL with a user name
      // differently (it fills the credential before the first request).
      const tokenOnly = bridgedGit({ token: PASSWORD });
      const filled = await tg.raw(tokenOnly, ['credential', 'fill'], {
        stdin: `protocol=http\nhost=example.com\nusername=${USER}\n\n`,
      });
      expect(filled.stdout).toContain(`username=${USER}\npassword=${PASSWORD}\n`);
      const anonymous = await tg.raw(tokenOnly, ['credential', 'fill'], {
        stdin: 'protocol=http\nhost=example.com\n\n',
      });
      expect(anonymous.stdout).toContain(`username=token\npassword=${PASSWORD}\n`);
    });

    httpIt('sends the expiry and refresh token a provider returns', async () => {
      const readsExpiry = gitAtLeast(2, 40);
      const readsRefreshToken = gitAtLeast(2, 41);
      const expiry = new Date(Date.UTC(2100, 0, 1, 0, 0, 0, 999));
      const fresh = bridgedGit({
        provider: () => ({
          username: USER,
          password: PASSWORD,
          passwordExpiry: expiry,
          oauthRefreshToken: 'refresh-me',
        }),
      });
      const filled = await tg.raw(fresh, ['credential', 'fill'], {
        stdin: 'protocol=http\nhost=example.com\n\n',
      });
      expect(filled.stdout).toContain(`username=${USER}\npassword=${PASSWORD}\n`);
      expect(filled.stdout.includes('password_expiry_utc=4102444800\n')).toBe(readsExpiry);
      expect(filled.stdout.includes('oauth_refresh_token=refresh-me\n')).toBe(readsRefreshToken);

      // Git does not use a password that has already expired: it asks the next helper.
      const expired = bridgedGit({
        provider: () => ({ username: USER, password: 'expired', passwordExpiry: new Date(-1000) }),
        fallback: { provider: () => ({ username: USER, password: PASSWORD }) },
      });
      const refilled = await tg.raw(expired, ['credential', 'fill'], {
        stdin: 'protocol=http\nhost=example.com\n\n',
      });
      expect(refilled.stdout).toContain(`password=${readsExpiry ? PASSWORD : 'expired'}\n`);

      for (const invalid of [
        { username: USER, password: PASSWORD, passwordExpiry: new Date(Number.NaN) },
        { username: USER, password: PASSWORD, passwordExpiry: 0 as unknown as Date },
        { username: USER, password: PASSWORD, oauthRefreshToken: 'a\nhost=evil' },
        { username: USER, password: PASSWORD, passwordExpiry: Object.create(Date.prototype) },
      ]) {
        const repo = await tg.openRepo(bridged, await client(), {
          credential: { provider: () => invalid },
        });
        await expect(tg.fetch(repo, { remote: 'origin' })).rejects.toBeInstanceOf(GitArgumentError);
      }

      // The answer is read once, so a getter cannot pass the check and then return a
      // protocol-breaking value; a Date from another realm is accepted.
      let reads = 0;
      const answer = Object.defineProperty(
        { username: USER, password: PASSWORD },
        'oauthRefreshToken',
        {
          get: () => (++reads > 1 ? 'a\nhost=evil' : 'fine'),
          enumerable: true,
        },
      );
      const once = await tg.openRepo(bridged, await client(), {
        credential: { provider: () => answer },
      });
      await tg.fetch(once, { remote: 'origin' });
      expect(reads).toBe(1);
      const foreign = runInNewContext('new Date(Date.UTC(2100, 0, 1))') as Date;
      expect(foreign instanceof Date).toBe(false);
      const otherRealm = bridgedGit({
        provider: () => ({ username: USER, password: PASSWORD, passwordExpiry: foreign }),
      });
      const realmFilled = await tg.raw(otherRealm, ['credential', 'fill'], {
        stdin: 'protocol=http\nhost=example.com\n\n',
      });
      expect(realmFilled.stdout).toContain(`password=${PASSWORD}\n`);
      expect(realmFilled.stdout.includes('password_expiry_utc=4102444800\n')).toBe(readsExpiry);
    });

    it('passes a refresh token from an earlier helper to the provider', async () => {
      // A helper answers with a password that has expired and a refresh token, as `cache` does.
      // Git 2.41 and later drop the password, keep the token and ask the next helper.
      const expired =
        `!f() { test "$1" = get && echo username=${USER} && echo password=old && ` +
        'echo password_expiry_utc=1 && echo oauth_refresh_token=refresh-me; }; f';
      const requests: CredentialRequest[] = [];
      const chained = bridgedGit({
        helper: expired,
        fallback: {
          provider: (request) => {
            requests.push(request);
            return { username: USER, password: PASSWORD };
          },
        },
      });
      const filled = await tg.raw(chained, ['credential', 'fill'], {
        stdin: 'protocol=http\nhost=example.com\n\n',
      });
      if (gitAtLeast(2, 41)) {
        expect(filled.stdout).toContain(`password=${PASSWORD}\n`);
        expect(requests).toHaveLength(1);
        expect(requests[0]).toMatchObject({ username: USER, oauthRefreshToken: 'refresh-me' });
      } else {
        expect(requests.every((request) => request.oauthRefreshToken === undefined)).toBe(true);
      }
    });

    httpIt('answers with an authentication scheme when Git offers authtype', async () => {
      // Git 2.46 and later offer `capability[]=authtype` for their own HTTP requests.
      const offersAuthtype = gitAtLeast(2, 46);
      const requests: CredentialRequest[] = [];
      const repo = await tg.openRepo(bridged, await client(), {
        credential: {
          provider: (request) => {
            requests.push(request);
            return request.capabilities?.includes('authtype')
              ? { authtype: 'Bearer', credential: BEARER_TOKEN }
              : { username: USER, password: PASSWORD };
          },
        },
      });
      const seen = authorizations.length;
      await tg.fetch(repo, { remote: 'origin' });
      expect(requests.length).toBeGreaterThan(0);
      expect(requests[0]?.capabilities?.includes('authtype') ?? false).toBe(offersAuthtype);
      expect(authorizations.slice(seen).includes(`Bearer ${BEARER_TOKEN}`)).toBe(offersAuthtype);

      // `git credential fill` offers the capability when its input does, and passes
      // `ephemeral`, the expiry and the refresh token on.
      const scheme = bridgedGit({
        provider: () => ({
          authtype: 'Bearer',
          credential: BEARER_TOKEN,
          ephemeral: true,
          passwordExpiry: new Date(Date.UTC(2100, 0, 1)),
          oauthRefreshToken: 'refresh-me',
        }),
      });
      if (offersAuthtype) {
        const filled = await tg.raw(scheme, ['credential', 'fill'], {
          stdin: 'capability[]=authtype\nprotocol=http\nhost=example.com\n\n',
        });
        expect(filled.stdout).toContain(
          `authtype=Bearer\ncredential=${BEARER_TOKEN}\nephemeral=1\n`,
        );
        expect(filled.stdout).toContain('oauth_refresh_token=refresh-me\n');
        expect(filled.stdout).toContain('password_expiry_utc=4102444800\n');
        // An expired scheme credential is skipped like an expired password, and its
        // `ephemeral` does not carry over to the next answer.
        const expired = bridgedGit({
          provider: () => ({
            authtype: 'Bearer',
            credential: 'expired',
            ephemeral: true,
            passwordExpiry: new Date(-1000),
          }),
          fallback: { provider: () => ({ authtype: 'Bearer', credential: BEARER_TOKEN }) },
        });
        const refilled = await tg.raw(expired, ['credential', 'fill'], {
          stdin: 'capability[]=authtype\nprotocol=http\nhost=example.com\n\n',
        });
        expect(refilled.stdout).toContain(`credential=${BEARER_TOKEN}\n`);
        expect(refilled.stdout).not.toContain('ephemeral=1');
        // A username and password that replace it are not ephemeral either.
        const toPassword = bridgedGit({
          provider: () => ({
            authtype: 'Bearer',
            credential: 'expired',
            ephemeral: true,
            passwordExpiry: new Date(-1000),
          }),
          fallback: { provider: () => ({ username: USER, password: PASSWORD }) },
        });
        const passwordFill = await tg.raw(toPassword, ['credential', 'fill'], {
          stdin: 'capability[]=authtype\nprotocol=http\nhost=example.com\n\n',
        });
        expect(passwordFill.stdout).toContain(`password=${PASSWORD}\n`);
        expect(passwordFill.stdout).not.toContain('ephemeral=1');
      }
      // Without the capability, a scheme answer is refused instead of being dropped by Git.
      await expect(
        tg.raw(scheme, ['credential', 'fill'], { stdin: 'protocol=http\nhost=example.com\n\n' }),
      ).rejects.toBeInstanceOf(GitArgumentError);

      for (const invalid of [
        { authtype: 'Bear er', credential: BEARER_TOKEN },
        { authtype: '', credential: BEARER_TOKEN },
        { authtype: 'Bearer', credential: '' },
        { authtype: 'Bearer', credential: 'a\nhost=evil' },
        { authtype: 'Bearer', credential: BEARER_TOKEN, ephemeral: 'yes' },
        { authtype: 'Bearer', credential: BEARER_TOKEN, username: USER },
        { authtype: 'Bearer', credential: BEARER_TOKEN, passwordExpiry: new Date(Number.NaN) },
        { authtype: 'Bearer', credential: BEARER_TOKEN, oauthRefreshToken: 'a\nb' },
        { authtype: 'Bearer' },
      ]) {
        const refused = bridgedGit({
          provider: () => invalid as unknown as Credential,
        });
        await expect(
          tg.raw(refused, ['credential', 'fill'], {
            stdin: 'capability[]=authtype\nprotocol=http\nhost=example.com\n\n',
          }),
        ).rejects.toBeInstanceOf(GitArgumentError);
      }

      // A scheme credential that the server refuses is reported to onAuthFailure.
      if (offersAuthtype) {
        const failures: CredentialRequest[] = [];
        const wrong = await tg.openRepo(bridged, await client(), {
          credential: {
            provider: () => ({ authtype: 'Bearer', credential: 'wrong' }),
            onAuthFailure: (_failure, request) => failures.push(request),
          },
        });
        const error = await fetchError(tg.fetch(wrong, { remote: 'origin' }));
        expect(error.needsAuthentication(), error.context.stderr).toBe(true);
        expect(failures).toHaveLength(1);
        expect(failures[0]).not.toHaveProperty('credential');
      }
    });

    httpIt('reports a rejected credential to onAuthFailure', async () => {
      const failures: [Error, CredentialRequest][] = [];
      const repo = await tg.openRepo(bridged, await client(), {
        credential: {
          username: USER,
          password: 'wrong',
          onAuthFailure: (failure, request) => failures.push([failure, request]),
        },
      });
      const error = await fetchError(tg.fetch(repo, { remote: 'origin' }));
      expect(error.needsAuthentication(), error.context.stderr).toBe(true);
      expect(failures).toHaveLength(1);
      expect(failures[0]?.[1]).toMatchObject({ protocol: 'http', username: USER });
      expect(failures[0]?.[0].message).toMatch(/rejected the credential/);
    });

    httpIt('falls back to the next helper when a provider has no answer', async () => {
      let asked = 0;
      const unanswered = (): undefined => {
        asked += 1;
        return undefined;
      };
      for (const credential of [
        { provider: unanswered, fallback: { helper: HELPER } },
        {
          provider: unanswered,
          fallback: { provider: () => ({ username: USER, password: PASSWORD }) },
        },
      ] satisfies CredentialConfig[]) {
        const repo = await tg.openRepo(bridged, await client(), { credential });
        await tg.fetch(repo, { remote: 'origin' });
      }
      expect(asked).toBe(2);
    });

    httpIt('rejects with the error a provider threw, or with an invalid answer', async () => {
      const thrown = new Error('vault unavailable');
      const failing = await tg.openRepo(bridged, await client(), {
        credential: { provider: () => Promise.reject(thrown) },
      });
      await expect(tg.fetch(failing, { remote: 'origin' })).rejects.toBe(thrown);

      // A rejection without a reason is still reported as a provider failure.
      const silent = await tg.openRepo(bridged, await client(), {
        credential: { provider: () => Promise.reject() },
      });
      await expect(tg.fetch(silent, { remote: 'origin' })).rejects.toBeUndefined();

      const invalid = await tg.openRepo(bridged, await client(), {
        credential: { provider: () => ({ username: USER, password: `${PASSWORD}\nhost=evil` }) },
      });
      await expect(tg.fetch(invalid, { remote: 'origin' })).rejects.toBeInstanceOf(
        GitArgumentError,
      );
    });

    httpIt(
      'applies context credentials to clone, and replaces them with those of openRepo()',
      async () => {
        const withProvider = bridgedGit({
          provider: () => ({ username: USER, password: PASSWORD }),
        });
        clientCount += 1;
        const target = join(tempDir, `clone-${clientCount}`);
        await tg.clone(withProvider, url, target);
        expect(execFileSync('git', ['-C', target, 'rev-parse', 'origin/main']).toString()).toMatch(
          /^[0-9a-f]{40}/,
        );
        // A repository without its own credential keeps the context provider.
        const inherited = await tg.openRepo(withProvider, await client());
        await tg.fetch(inherited, { remote: 'origin' });
        // The credential of openRepo() replaces the context one as a whole: the provider is gone.
        const replaced = await tg.openRepo(withProvider, await client(), {
          credential: { username: USER },
        });
        const error = await fetchError(tg.fetch(replaced, { remote: 'origin' }));
        expect(error.needsAuthentication(), error.context.stderr).toBe(true);
        expect(spawned.at(-1)?.argv).toContain(`credential.username=${USER}`);
        expect(spawned.at(-1)?.argv.join(' ')).not.toContain('TYPE_GIT');
      },
    );

    httpIt('keeps the configured helpers first with configuredHelpers: keep', async () => {
      const repo = await tg.openRepo(bridged, await client(), {
        credential: { configuredHelpers: 'keep', token: PASSWORD, username: USER },
      });
      await tg.fetch(repo, { remote: 'origin' });
      expect(spawned.at(-1)?.argv).not.toContain('credential.helper=');
    });

    httpIt('aborts a provider together with the command', async () => {
      const controller = new AbortController();
      let providerSignal: AbortSignal | undefined;
      const repo = await tg.openRepo(bridged, await client(), {
        credential: {
          provider: (_request, { signal }) => {
            providerSignal = signal;
            controller.abort();
            return new Promise(() => undefined);
          },
        },
      });
      const error = await fetchError(
        tg.fetch(repo, { remote: 'origin', signal: controller.signal }),
      );
      expect(error.kind).toBe('Aborted');
      expect(providerSignal?.aborted).toBe(true);
    });

    httpIt('keeps the provider of a class instance next to credentialHelper', async () => {
      class Vault {
        public calls = 0;
        public provider(): Promise<{ username: string; password: string }> {
          this.calls += 1;
          return Promise.resolve({ username: USER, password: PASSWORD });
        }
      }
      const vault = new Vault();
      const repo = await tg.openRepo(bridged, await client(), {
        credential: vault as CredentialConfig,
        credentialHelper: '!false',
      });
      await tg.fetch(repo, { remote: 'origin' });
      expect(vault.calls).toBe(1);
    });

    httpIt('keeps type-git helpers when an empty helper clears the configured ones', async () => {
      const repo = await tg.openRepo(bridged, await client(), {
        credential: { provider: () => ({ username: USER, password: PASSWORD }), helper: '' },
      });
      await tg.fetch(repo, { remote: 'origin' });
      const argv = spawned.at(-1)?.argv ?? [];
      const helpers = argv.filter((word) => word.startsWith('credential.helper='));
      expect(helpers[0]).toBe('credential.helper=');
      expect(helpers.at(-1)?.startsWith('credential.helper=!cd / && ')).toBe(true);
    });

    it('answers with the configuration as it was when the repository was opened', async () => {
      const config: CredentialConfig = { url: 'https://a.example', token: 'first' };
      const scoped = await tg.openRepo(bridgedGit(config), await client());
      config.url = 'https://b.example';
      config.token = 'second';
      const filled = await tg.raw(scoped, ['credential', 'fill'], {
        stdin: 'protocol=https\nhost=a.example\n\n',
      });
      expect(filled.stdout).toContain('password=first\n');
    });

    it('keeps every fallback level as it was when the repository was opened', async () => {
      const fallback: CredentialConfig = { url: 'https://a.example', token: 'first' };
      const scoped = await tg.openRepo(bridgedGit({ fallback }), await client());
      fallback.url = 'https://b.example';
      fallback.token = 'second';
      const filled = await tg.raw(scoped, ['credential', 'fill'], {
        stdin: 'protocol=https\nhost=a.example\n\n',
      });
      expect(filled.stdout).toContain('password=first\n');
    });

    it('keeps the credential that credential fill prints out of the audit end event', async () => {
      const ends: string[] = [];
      const auditing: GitContext = {
        runtime: {
          exec: recording,
          fs: new NodeFsAdapter(),
          credential: new SocketCredentialBridge(currentNodeRuntime()),
        },
        env: { GIT_CONFIG_NOSYSTEM: '1' },
        credential: { token: PASSWORD },
        audit: {
          onAudit: (event) => {
            if (event.type === 'end') {
              ends.push(event.stdout);
            }
          },
        },
      };
      const filled = await tg.raw(auditing, ['credential', 'fill'], {
        stdin: 'protocol=https\nhost=example.com\n\n',
      });
      expect(filled.stdout).toContain(`password=${PASSWORD}`);
      expect(ends.at(-1)).toBe('');
    });

    it('leaves no endpoint open when the audit callback throws', async () => {
      const endpoints = async (): Promise<number> =>
        (await readdir(tmpdir())).filter((name) => name.startsWith('type-git-cred-')).length;
      const before = await endpoints();
      let failAudit = false;
      const auditing: GitContext = {
        runtime: {
          exec: recording,
          fs: new NodeFsAdapter(),
          credential: new SocketCredentialBridge(currentNodeRuntime()),
        },
        credential: { token: PASSWORD },
        audit: {
          onAudit: () => {
            if (failAudit) {
              throw new Error('audit failed');
            }
          },
        },
      };
      failAudit = true;
      await expect(tg.raw(auditing, ['version'])).rejects.toThrow('audit failed');
      expect(await endpoints()).toBe(before);
    });

    it('reports a cleanup failure on the audit end event, keeping the result', async () => {
      const inner = new SocketCredentialBridge(currentNodeRuntime());
      const cleanup = new Error('cannot remove endpoint');
      const ends: unknown[] = [];
      const failingClose: GitContext = {
        runtime: {
          exec: recording,
          fs: new NodeFsAdapter(),
          credential: {
            helperCommand: (slot) => inner.helperCommand(slot),
            listen: async (answer) => {
              const session = await inner.listen(answer);
              return {
                env: session.env,
                close: async () => {
                  await session.close();
                  throw cleanup;
                },
              };
            },
          },
        },
        credential: { username: USER, password: PASSWORD },
        audit: {
          onAudit: (event) => {
            if (event.type === 'end') {
              ends.push(event.cleanupError);
            }
          },
        },
      };
      const filled = await tg.raw(failingClose, ['credential', 'fill'], {
        stdin: 'protocol=https\nhost=example.com\n\n',
      });
      expect(filled.exitCode).toBe(0);
      expect(filled.stdout).toContain(`password=${PASSWORD}`);
      expect(ends.at(-1)).toBe(cleanup);
    });

    it('answers only for the URL that url names', async () => {
      const hosts: string[] = [];
      const scoped = bridgedGit({
        url: 'https://example.com',
        username: USER,
        provider: (request) => {
          hosts.push(request.host);
          return { username: USER, password: PASSWORD };
        },
      });
      const fill = (host: string) =>
        tg.raw(scoped, ['credential', 'fill'], {
          stdin: `protocol=https\nhost=${host}\n\n`,
          env: { GIT_ASKPASS: 'false' },
        });
      const matching = await fill('example.com');
      expect(matching.stdout).toContain(`password=${PASSWORD}\n`);
      const other = await fill('other.example');
      // Git found no helper for the host, then failed to prompt.
      expect(other.exitCode).not.toBe(0);
      expect(other.stdout).not.toContain(PASSWORD);
      expect(hosts).toEqual(['example.com']);
      expect(spawned.at(-1)?.argv).toContain(`credential.https://example.com.username=${USER}`);
    });

    it('needs an adapter with a credential bridge, and checks the values', async () => {
      const path = await client();
      await expect(
        tg.openRepo(git, path, { credential: { token: PASSWORD } }),
      ).rejects.toMatchObject({
        kind: 'CapabilityMissing',
      });
      for (const credential of [
        { password: 'a\nb' },
        { provider: 'x' as unknown as CredentialConfig['provider'] },
        { configuredHelpers: 'all' as unknown as 'keep' },
        { token: '' },
        { password: '' },
        { token: PASSWORD, url: 'https://example.com/?a=b' },
        { token: PASSWORD, url: '' },
      ]) {
        await expect(tg.openRepo(bridged, path, { credential })).rejects.toBeInstanceOf(
          GitArgumentError,
        );
      }
      const cycle: CredentialConfig = { helper: HELPER };
      cycle.fallback = cycle;
      await expect(tg.openRepo(bridged, path, { credential: cycle })).rejects.toThrow(/nested/);
    });
  });
});
