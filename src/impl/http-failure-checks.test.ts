/**
 * `GitError.isCertificateProblem()` and `isRemoteRepositoryNotFound()` against real Git: an HTTPS
 * server with a certificate Git does not trust, one that names another host, a pinned key that
 * does not match, and HTTP status codes. The certificate is made with the `openssl` command when
 * the test starts; without it the certificate tests are skipped, with the reason.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { createServer as createHttpsServer, type Server as HttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { lacksGitFeature } from '../../test/support/git-features.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import { GitError } from '../core/types.js';

const INHERITED_TO_REMOVE = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'http_proxy',
  'https_proxy',
  'ALL_PROXY',
  'all_proxy',
  'NO_PROXY',
  'no_proxy',
  // Certificate settings of the environment would decide which certificates Git trusts.
  'GIT_SSL_CAINFO',
  'GIT_SSL_CAPATH',
  'GIT_SSL_NO_VERIFY',
];

const NO_HTTP = lacksGitFeature('http', 'the HTTP failure checks');
const NO_OPENSSL =
  spawnSync('openssl', ['version'], { encoding: 'utf8' }).status !== 0
    ? 'the openssl command is not available to make a test certificate'
    : undefined;
const httpIt = it.skipIf(NO_HTTP);
const httpsIt = it.skipIf(NO_HTTP || NO_OPENSSL !== undefined);

function listen(server: HttpServer | HttpsServer): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });
}

function close(server: HttpServer | HttpsServer | undefined): Promise<void> {
  return new Promise((resolve) => (server ? server.close(() => resolve()) : resolve()));
}

/** `/<status>/repo.git` answers every request with that HTTP status. */
function answerStatus(req: { url?: string }, res: import('node:http').ServerResponse): void {
  const status = Number((req.url ?? '').split('/')[1]);
  res.writeHead(status, status === 401 ? { 'WWW-Authenticate': 'Basic realm="test"' } : {});
  res.end('refused\n');
}

describe('HTTP failure checks against real Git', () => {
  let tempDir: string;
  let certFile: string;
  let httpServer: HttpServer;
  let httpBase: string;
  let httpsServer: HttpsServer | undefined;
  let httpsPort = 0;

  function context(home: string, env: Record<string, string> = {}): GitContext {
    return {
      runtime: createNodeAdapters(),
      home,
      // Proxies would answer for the server, and a prompt would hang.
      inheritEnv: { remove: INHERITED_TO_REMOVE },
      // The checks read Git's English messages.
      env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C', ...env },
    };
  }

  async function failure(git: GitContext, url: string): Promise<GitError> {
    const error = await tg.lsRemote(git, url).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return error as GitError;
  }

  function expectChecks(error: GitError, certificate: boolean, notFound: boolean): void {
    const why = `stderr: ${error.context.stderr}`;
    expect(error.isCertificateProblem(), why).toBe(certificate);
    expect(error.isRemoteRepositoryNotFound(), why).toBe(notFound);
    expect(error.isRetryable(), why).toBe(false);
    expect(error.needsAuthentication(), why).toBe(false);
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-http-failures-'));
    await mkdir(join(tempDir, 'home'));
    httpServer = createHttpServer(answerStatus);
    httpBase = `http://127.0.0.1:${await listen(httpServer)}`;
    if (NO_OPENSSL === undefined) {
      // A self-signed certificate for 127.0.0.1 only, which Git trusts only with http.sslCAInfo.
      const keyFile = join(tempDir, 'key.pem');
      certFile = join(tempDir, 'cert.pem');
      execFileSync(
        'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-keyout',
          keyFile,
          '-out',
          certFile,
          '-days',
          '2',
          '-subj',
          '/CN=type-git test',
          '-addext',
          'subjectAltName=IP:127.0.0.1',
        ],
        { stdio: 'ignore' },
      );
      httpsServer = createHttpsServer(
        { key: await readFile(keyFile), cert: await readFile(certFile) },
        answerStatus,
      );
      httpsPort = await listen(httpsServer);
    }
  });

  afterAll(async () => {
    await Promise.all([close(httpServer), close(httpsServer)]);
    await rm(tempDir, { recursive: true, force: true });
  });

  httpsIt('recognizes a certificate Git does not trust', async () => {
    const error = await failure(
      context(join(tempDir, 'home')),
      `https://127.0.0.1:${httpsPort}/404/repo.git`,
    );
    expectChecks(error, true, false);
    expect(error.category).toBe('unknown');
  });

  httpsIt('recognizes a trusted certificate that names another host', async () => {
    const git = context(join(tempDir, 'home'), { GIT_SSL_CAINFO: certFile });
    const error = await failure(git, `https://localhost:${httpsPort}/404/repo.git`);
    expect(error.context.stderr).toMatch(/localhost/);
    expect(error.context.stderr).not.toMatch(/self-signed|self signed/);
    expectChecks(error, true, false);
  });

  httpsIt('recognizes a server key that http.pinnedPubkey does not name', async () => {
    const home = join(tempDir, 'pinned');
    await mkdir(home, { recursive: true });
    await writeFile(
      join(home, '.gitconfig'),
      '[http]\n\tpinnedPubkey = sha256//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=\n',
    );
    const git = context(home, { GIT_SSL_CAINFO: certFile });
    const error = await failure(git, `https://127.0.0.1:${httpsPort}/404/repo.git`);
    expect(error.context.stderr).toMatch(/public key does not match pinned public key/);
    expectChecks(error, true, false);
  });

  httpsIt('recognizes no repository behind a trusted HTTPS server', async () => {
    const git = context(join(tempDir, 'home'), { GIT_SSL_CAINFO: certFile });
    const error = await failure(git, `https://127.0.0.1:${httpsPort}/404/repo.git`);
    expectChecks(error, false, true);
    expect(error.message).toMatch(/^repository '.*' not found$/);
  });

  httpIt('recognizes no repository behind an HTTP server, and no other status', async () => {
    const git = context(join(tempDir, 'home'));
    expectChecks(await failure(git, `${httpBase}/404/repo.git`), false, true);
    expectChecks(await failure(git, `${httpBase}/500/repo.git`), false, false);
    const forbidden = await failure(git, `${httpBase}/403/repo.git`);
    expect(forbidden.isCertificateProblem()).toBe(false);
    expect(forbidden.isRemoteRepositoryNotFound()).toBe(false);
  });
});
