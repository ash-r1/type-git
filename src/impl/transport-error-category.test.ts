/**
 * Error categories of transport failures, against real Git.
 *
 * `detectErrorCategory` reads Git's stderr, so its patterns are only as good as the messages they
 * were written for. These tests make real Git fail against local servers (HTTP status codes,
 * dropped connections, a stalled server, closed ports, an unresolvable host) and check the
 * category, `isRetryable()` and `needsAuthentication()` of the resulting `GitError`. No network
 * access is needed: the unresolvable host uses the reserved `.invalid` top-level domain.
 */

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import {
  type AddressInfo,
  createServer as createNetServer,
  type Server,
  type Socket,
} from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { Git } from '../core/git.js';
import { GitError, type GitErrorCategory } from '../core/types.js';
import { createGit } from './git-impl.js';

const USE_LEGACY_VERSION = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';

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

function listen(server: Server | HttpServer): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });
}

function close(server: Server | HttpServer): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

/** A port that nothing listens on: bound, then released. */
async function closedPort(): Promise<number> {
  const server = createNetServer();
  const port = await listen(server);
  await close(server);
  return port;
}

describe('transport error categories against real Git', () => {
  let tempDir: string;
  let git: Git;
  let httpServer: HttpServer;
  let httpBase: string;
  let rawServer: Server;
  let rawBase: string;
  let sourceRepo: string;
  const sockets = new Set<Socket>();

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-transport-errors-'));
    const home = join(tempDir, 'home');
    await mkdir(home);
    git = await createGit({
      adapters: createNodeAdapters(),
      home,
      // Proxies would turn every failure into the proxy's own answer, and a prompt would hang.
      inheritEnv: { remove: PROXY_VARIABLES },
      // The patterns read Git's English messages.
      env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' },
      useLegacyVersion: USE_LEGACY_VERSION,
    });

    // `/<status>/repo.git` answers every request with that HTTP status.
    // A repository with one commit, whose refs `/rpc/<status>/repo.git` lists.
    sourceRepo = join(tempDir, 'source.git');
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

    // `/<status>/repo.git` answers every request with that HTTP status. `/rpc/<status>/repo.git`
    // lists the refs (protocol v0) and answers the pack request with that status.
    httpServer = createHttpServer((req, res) => {
      const segments = (req.url ?? '').split('/');
      if (segments[1] === 'rpc') {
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
        } else {
          req.resume();
          req.on('end', () => {
            res.writeHead(Number(segments[2]));
            res.end('refused\n');
          });
        }
        return;
      }
      const status = Number(segments[1]);
      const headers: Record<string, string> =
        status === 401 ? { 'WWW-Authenticate': 'Basic realm="test"' } : {};
      res.writeHead(status, headers);
      res.end('refused\n');
    });
    httpBase = `http://127.0.0.1:${await listen(httpServer)}`;

    // Breaks the HTTP exchange in the way the first path segment names.
    rawServer = createNetServer((socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => undefined);
      socket.once('data', (data) => {
        const path = data.toString('latin1').split(' ')[1] ?? '';
        if (path.startsWith('/reset/')) {
          socket.resetAndDestroy();
        } else if (path.startsWith('/empty/')) {
          socket.end();
        } else if (path.startsWith('/partial/')) {
          socket.write(
            'HTTP/1.1 200 OK\r\n' +
              'Content-Type: application/x-git-upload-pack-advertisement\r\n' +
              'Content-Length: 1000\r\n\r\n001e# service=git-upload-pack\n',
          );
          setTimeout(() => socket.destroy(), 50);
        }
        // `/stall/` never answers.
      });
    });
    rawBase = `http://127.0.0.1:${await listen(rawServer)}`;
  });

  afterAll(async () => {
    for (const socket of sockets) {
      socket.destroy();
    }
    await Promise.all([close(httpServer), close(rawServer)]);
    await rm(tempDir, { recursive: true, force: true });
  });

  /** The error of a failing `lsRemote`, which is a typed operation. */
  async function failure(url: string): Promise<GitError> {
    const error = await git.lsRemote(url).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return error as GitError;
  }

  function expectCategory(error: GitError, category: GitErrorCategory): void {
    expect({ category: error.category, stderr: error.context.stderr }).toMatchObject({ category });
    expect(error.isRetryable()).toBe(category === 'network');
    expect(error.needsAuthentication()).toBe(category === 'auth');
  }

  it.each([
    ['401 without credentials', '/401/repo.git', ''],
    ['401 with rejected credentials', '/401/repo.git', 'user:wrong@'],
    ['403', '/403/repo.git', ''],
  ])('classifies HTTP %s as auth', async (_name, path, userinfo) => {
    const url = `${httpBase.replace('http://', `http://${userinfo}`)}${path}`;
    expectCategory(await failure(url), 'auth');
  });

  it.each([
    ['502', '/502/repo.git'],
    ['503', '/503/repo.git'],
    ['504', '/504/repo.git'],
  ])('classifies HTTP %s as network', async (_name, path) => {
    expectCategory(await failure(`${httpBase}${path}`), 'network');
  });

  it.each([
    ['403', 'auth'],
    ['502', 'network'],
    ['404', 'unknown'],
  ] as const)('classifies HTTP %s of the pack request as %s', async (status, category) => {
    const error = await git
      .clone(`${httpBase}/rpc/${status}/repo.git`, join(tempDir, `clone-rpc-${status}`))
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).context.stderr).toContain(`RPC failed; HTTP ${status}`);
    expectCategory(error as GitError, category);
  });

  it('does not classify HTTP 404 or 500 as network', async () => {
    expectCategory(await failure(`${httpBase}/404/repo.git`), 'unknown');
    expectCategory(await failure(`${httpBase}/500/repo.git`), 'unknown');
  });

  it.each([
    ['a reset connection', '/reset/repo.git'],
    ['an empty reply', '/empty/repo.git'],
    ['a truncated response', '/partial/repo.git'],
  ])('classifies %s as network', async (_name, path) => {
    expectCategory(await failure(`${rawBase}${path}`), 'network');
  });

  it('classifies a stalled transfer stopped by http.lowSpeedTime as network', async () => {
    const error = await git
      .raw(['ls-remote', `${rawBase}/stall/repo.git`], {
        throwOnNonZero: true,
        env: { GIT_HTTP_LOW_SPEED_LIMIT: '1000', GIT_HTTP_LOW_SPEED_TIME: '1' },
      })
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(error).toBeInstanceOf(GitError);
    expectCategory(error as GitError, 'network');
  });

  it('classifies a refused HTTP connection as network', async () => {
    expectCategory(await failure(`http://127.0.0.1:${await closedPort()}/repo.git`), 'network');
  });

  it('classifies a refused git:// connection as network', async () => {
    expectCategory(await failure(`git://127.0.0.1:${await closedPort()}/repo.git`), 'network');
  });

  it('classifies an unresolvable host as network', async () => {
    expectCategory(await failure('http://type-git-test.invalid/repo.git'), 'network');
  });

  it('does not classify a missing local repository as network', async () => {
    const missing = join(tempDir, 'missing.git');
    expectCategory(await failure(pathToFileURL(missing).href), 'unknown');
  });
});
