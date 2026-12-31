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
import { randomBytes } from 'node:crypto';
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
import * as tg from '../../test/support/api.js';
import { lacksGitFeature } from '../../test/support/git-features.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import { GitError, type GitErrorCategory } from '../core/types.js';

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

const NO_HTTP = lacksGitFeature('http', 'the HTTP transport error categories');
/** A test that talks HTTP to the local server. */
const httpIt = it.skipIf(NO_HTTP);

describe('transport error categories against real Git', () => {
  let tempDir: string;
  let git: GitContext;
  let httpServer: HttpServer;
  let httpBase: string;
  let rawServer: Server;
  let rawBase: string;
  let closingServer: Server;
  let closingPort: number;
  let sourceRepo: string;
  const sockets = new Set<Socket>();

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-transport-errors-'));
    const home = join(tempDir, 'home');
    await mkdir(home);
    git = {
      runtime: createNodeAdapters(),
      home,
      // Proxies would turn every failure into the proxy's own answer, and a prompt would hang.
      inheritEnv: { remove: PROXY_VARIABLES },
      // The patterns read Git's English messages.
      env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' },
    };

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

    // Closes every connection as soon as it is accepted, before any TLS handshake.
    closingServer = createNetServer((socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => undefined);
      socket.end();
    });
    closingPort = await listen(closingServer);
  });

  afterAll(async () => {
    for (const socket of sockets) {
      socket.destroy();
    }
    await Promise.all([close(httpServer), close(rawServer), close(closingServer)]);
    await rm(tempDir, { recursive: true, force: true });
  });

  /** The error of a failing `lsRemote`, which is a typed operation. */
  async function failure(url: string): Promise<GitError> {
    const error = await tg.lsRemote(git, url).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return error as GitError;
  }

  function expectCategory(error: GitError, category: GitErrorCategory): void {
    expect(error.category, `stderr: ${error.context.stderr}`).toBe(category);
    expect(error.isRetryable()).toBe(category === 'network');
    expect(error.needsAuthentication()).toBe(category === 'auth');
  }

  httpIt.each([
    ['401 without credentials', '/401/repo.git', ''],
    ['401 with rejected credentials', '/401/repo.git', 'user:wrong@'],
    ['403', '/403/repo.git', ''],
  ])('classifies HTTP %s as auth', async (_name, path, userinfo) => {
    const url = `${httpBase.replace('http://', `http://${userinfo}`)}${path}`;
    expectCategory(await failure(url), 'auth');
  });

  httpIt.each([
    ['408', '/408/repo.git'],
    ['429', '/429/repo.git'],
    ['502', '/502/repo.git'],
    ['503', '/503/repo.git'],
    ['504', '/504/repo.git'],
  ])('classifies HTTP %s as network', async (_name, path) => {
    expectCategory(await failure(`${httpBase}${path}`), 'network');
  });

  httpIt.each([
    ['403', 'auth'],
    ['502', 'network'],
    ['404', 'unknown'],
  ] as const)('classifies HTTP %s of the pack request as %s', async (status, category) => {
    const error = await tg
      .clone(git, `${httpBase}/rpc/${status}/repo.git`, join(tempDir, `clone-rpc-${status}`))
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).context.stderr).toContain(`RPC failed; HTTP ${status}`);
    expectCategory(error as GitError, category);
  });

  httpIt('does not classify HTTP 404 or 500 as network', async () => {
    expectCategory(await failure(`${httpBase}/404/repo.git`), 'unknown');
    expectCategory(await failure(`${httpBase}/500/repo.git`), 'unknown');
  });

  httpIt.each([
    ['a reset connection', '/reset/repo.git'],
    ['an empty reply', '/empty/repo.git'],
    ['a truncated response', '/partial/repo.git'],
  ])('classifies %s as network', async (_name, path) => {
    expectCategory(await failure(`${rawBase}${path}`), 'network');
  });

  httpIt('classifies a stalled transfer stopped by http.lowSpeedTime as network', async () => {
    const error = await tg
      .raw(git, ['ls-remote', `${rawBase}/stall/repo.git`], {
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

  httpIt('classifies a refused HTTP connection as network', async () => {
    expectCategory(await failure(`http://127.0.0.1:${await closedPort()}/repo.git`), 'network');
  });

  it('classifies a refused git:// connection as network', async () => {
    expectCategory(await failure(`git://127.0.0.1:${await closedPort()}/repo.git`), 'network');
  });

  httpIt('classifies an unresolvable host as network', async () => {
    expectCategory(await failure('http://type-git-test.invalid/repo.git'), 'network');
  });

  httpIt('classifies a TLS connection closed during the handshake as network', async () => {
    expectCategory(await failure(`https://127.0.0.1:${closingPort}/repo.git`), 'network');
  });

  /**
   * Runs `ls-remote` over ssh with a stand-in for ssh that prints `stderr` and exits 255, as ssh
   * does when the server refuses the session. Git adds its own lines after it.
   */
  async function sshFailure(stderr: string): Promise<GitError> {
    const error = await tg
      .raw(git, ['ls-remote', 'ssh://git@example.invalid/owner/repo.git'], {
        throwOnNonZero: true,
        env: {
          // Git appends the ssh arguments, which the function ignores.
          GIT_SSH_COMMAND: `fake_ssh() { printf '%s\\n' "$TYPE_GIT_FAKE_SSH_STDERR" >&2; exit 255; }; fake_ssh`,
          GIT_SSH_VARIANT: 'ssh',
          TYPE_GIT_FAKE_SSH_STDERR: stderr,
        },
      })
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).context.stderr).toContain(stderr);
    return error as GitError;
  }

  it.each([
    ['GitHub', 'ERROR: Repository not found.'],
    [
      'GitLab',
      'remote: \nremote: ========================================================================\n' +
        "remote: \nremote: ERROR: The project you were looking for could not be found or you don't " +
        'have permission to view it.\n',
    ],
    ['Bitbucket', 'conq: repository does not exist.'],
    [
      'GitLab (no repository yet)',
      'remote: \nremote: ========================================================================\n' +
        'remote: \nremote: A repository for this project does not exist yet.\n',
    ],
    [
      'Bitbucket Cloud',
      'The requested repository either does not exist or you do not have access. If you ' +
        "believe this repository exists and you have access, make sure you're authenticated.",
    ],
    [
      'Bitbucket Data Center',
      'Repository not found\n' +
        'The requested repository does not exist, or you do not have permission to access it.',
    ],
    ['older GitLab', 'GitLab: The project you were looking for could not be found.'],
    [
      'Azure DevOps',
      'remote: TF401019: The Git repository with name or identifier repo does not exist or you ' +
        'do not have permissions for the operation you are attempting.',
    ],
  ])('does not classify a repository that a %s ssh server does not find as network', async (_host, stderr) => {
    expectCategory(await sshFailure(stderr), 'unknown');
  });

  it.each([
    ['GitHub', 'ERROR: Permission to owner/repo.git denied to deploy-key.'],
    [
      'GitHub (read-only deploy key)',
      'ERROR: The key you are authenticating with has been marked as read only.',
    ],
    [
      'GitLab',
      'remote: \nremote: ========================================================================\n' +
        'remote: \nremote: You are not allowed to push code to this project.\n' +
        'remote: \nremote: ========================================================================\n' +
        'remote: \n',
    ],
    [
      'Bitbucket Cloud (read-only deploy key)',
      'repository access denied. access via a deployment key is read-only.',
    ],
    ['Bitbucket Cloud (older wording)', 'conq: repository access denied.'],
    [
      'GitLab (read-only deploy key)',
      'remote: \nremote: This deploy key does not have write access to this project.\nremote: \n',
    ],
    ['older GitLab', 'GitLab: You are not allowed to push code to this project.'],
  ])('classifies a %s ssh permission refusal as auth', async (_host, stderr) => {
    expectCategory(await sshFailure(stderr), 'auth');
  });

  it('classifies an ssh connection failure as network', async () => {
    expectCategory(
      await sshFailure('ssh: connect to host example.invalid port 22: Connection refused'),
      'network',
    );
  });

  it('does not classify an ssh host key that OpenSSH refuses as network or auth', async () => {
    expectCategory(
      await sshFailure(
        'No ED25519 host key is known for example.invalid and you have requested strict checking.\r\n' +
          'Host key verification failed.\r',
      ),
      'unknown',
    );
  });

  // The URL below takes a POSIX path, and the stand-in for ssh runs Git's command with `sh -c`.
  it.skipIf(process.platform === 'win32')(
    'classifies an ssh connection that breaks off during a clone as network',
    async () => {
      // A repository whose pack is larger than what the stand-in for ssh lets through.
      const big = join(tempDir, 'big.git');
      execFileSync('git', ['init', '-q', '--bare', big]);
      const blob = execFileSync('git', ['--git-dir', big, 'hash-object', '-w', '--stdin'], {
        input: randomBytes(1 << 20),
      })
        .toString()
        .trim();
      const tree = execFileSync('git', ['--git-dir', big, 'mktree'], {
        input: `100644 blob ${blob}\tdata\n`,
      })
        .toString()
        .trim();
      const commit = execFileSync('git', ['--git-dir', big, 'commit-tree', tree, '-m', 'big'], {
        env: { ...process.env, ...IDENTITY },
      })
        .toString()
        .trim();
      execFileSync('git', ['--git-dir', big, 'update-ref', 'refs/heads/main', commit]);

      const error = await tg
        .raw(git, ['clone', `ssh://git@example.invalid${big}`, join(tempDir, 'cut-clone')], {
          throwOnNonZero: true,
          env: {
            // Runs the command Git asks for, passes on the first 64 KiB of its output (inside the
            // pack; dd does not buffer, unlike head) and reports the cut as OpenSSH does when the
            // server closes the connection.
            GIT_SSH_COMMAND:
              'cut_ssh() { for a; do c=$a; done; sh -c "$c" | dd bs=1 count=65536 2>/dev/null; ' +
              "printf 'Connection to example.invalid closed by remote host.\\r\\n' >&2; exit 255; }; cut_ssh",
            GIT_SSH_VARIANT: 'ssh',
          },
        })
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(error).toBeInstanceOf(GitError);
      expectCategory(error as GitError, 'network');
    },
  );

  it('does not classify a missing local repository as network', async () => {
    const missing = join(tempDir, 'missing.git');
    expectCategory(await failure(pathToFileURL(missing).href), 'unknown');
  });
});
