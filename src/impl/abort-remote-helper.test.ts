/**
 * An aborted `clone`, `fetch` or `push` over HTTP also stops Git's remote helper, against real Git.
 *
 * Git starts `git remote-http` without its clean-on-exit flag, so the helper outlives a signal to
 * Git and keeps its connection open, without a deadline when the server does not answer. The
 * adapter stops Git's descendants in its process group with it (see `internal/process-tree.ts`).
 * The server here accepts connections and never answers; the test waits for the helper's
 * connection to close. On Windows, where Windows PowerShell ends the helper after Git, the wait is
 * longer: the first PowerShell start on a fresh runner took up to 5 seconds in CI (later ones
 * about half a second), and once apparently more than 20, so PowerShell is started once
 * beforehand and the wait allows a minute.
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { type AddressInfo, createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { lacksGitFeature } from '../../test/support/git-features.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import { GitError } from '../core/types.js';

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

const HELPER_STOP_MS = process.platform === 'win32' ? 60_000 : 3000;

/** Start Windows PowerShell once, so that the first abort does not pay for its cold start. */
function warmWindowsPowerShell(): void {
  if (process.platform === 'win32') {
    const systemRoot = process.env.SystemRoot ?? 'C:\\Windows';
    execFileSync(
      join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      [
        '-NoProfile',
        '-Command',
        '$null = Get-CimInstance -ClassName Win32_Process -Property ProcessId',
      ],
      { stdio: 'ignore' },
    );
  }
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

const NO_HTTP = lacksGitFeature('http', 'the remote helper abort checks');

describe.skipIf(NO_HTTP)('aborting a transfer stops the remote helper', () => {
  let tempDir: string;
  let ctx: GitContext;
  let server: Server;
  let url: string;
  let repo: tg.WorktreeRepo;
  const sockets = new Set<Socket>();

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-abort-helper-'));
    const home = join(tempDir, 'home');
    await mkdir(home);
    ctx = {
      runtime: createNodeAdapters(),
      home,
      inheritEnv: { remove: PROXY_VARIABLES },
      env: { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1' },
    };
    server = createServer((socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => undefined);
      // Read, so that the helper's close is noticed; never answer.
      socket.resume();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/stall.git`;

    const work = join(tempDir, 'work');
    execFileSync('git', ['init', '-q', work]);
    execFileSync(
      'git',
      [
        '-C',
        work,
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgSign=false',
      ].concat(['commit', '-q', '--allow-empty', '-m', 'initial']),
    );
    execFileSync('git', ['-C', work, 'remote', 'add', 'origin', url]);
    repo = (await tg.openRepo(ctx, work)) as tg.WorktreeRepo;
    warmWindowsPowerShell();
  }, 120_000);

  afterAll(async () => {
    for (const socket of sockets) {
      socket.destroy();
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(tempDir, { recursive: true, force: true });
  });

  async function abortOnceConnected(run: (signal: AbortSignal) => Promise<unknown>): Promise<void> {
    const controller = new AbortController();
    const pending = run(controller.signal);
    // The helper has connected: Git is waiting for the server's answer.
    expect(await waitUntil(() => sockets.size > 0, 10_000)).toBe(true);
    controller.abort();
    const error = await pending.then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).kind).toBe('Aborted');
    // The helper's connection closes with it.
    expect(await waitUntil(() => sockets.size === 0, HELPER_STOP_MS)).toBe(true);
  }

  it('clone', async () => {
    const dest = join(tempDir, 'clone');
    await abortOnceConnected((signal) => tg.clone(ctx, url, dest, { signal }));
    // On Windows Git is ended forcefully and cannot remove the directory.
    if (process.platform !== 'win32') {
      expect(existsSync(dest)).toBe(false);
    }
  }, 90_000);

  it('fetch', async () => {
    await abortOnceConnected((signal) => tg.fetch(repo, { remote: 'origin', signal }));
  }, 90_000);

  it('push', async () => {
    await abortOnceConnected((signal) =>
      tg.push(repo, { remote: 'origin', refspec: 'HEAD:refs/heads/main', signal }),
    );
  }, 90_000);
});
