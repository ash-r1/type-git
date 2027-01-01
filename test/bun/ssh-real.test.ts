/**
 * Transfers over a real OpenSSH client and server with the Bun adapters: the checks of
 * `test/support/ssh-server.ts` (clone, fetch, push, aborts that leave no process behind, a shared
 * connection, ssh's failures). Skipped without `sshd` unless `TYPE_GIT_REQUIRE_SSHD=true`, and on
 * Windows.
 * Run with: bun test test/bun/ssh-real.test.ts
 */

import { afterAll, beforeAll, describe, test } from 'bun:test';
import { createBunAdapters } from '../../src/adapters/bun/index.js';
import { findSshd, SSH_CHECKS, type SshServer, startSshServer } from '../support/ssh-server.js';

describe.skipIf(findSshd() === undefined)('Bun: transfers over a real OpenSSH server', () => {
  let server: SshServer | undefined;

  beforeAll(async () => {
    server = await startSshServer();
  }, 60_000);

  afterAll(async () => {
    await server?.stop();
  });

  for (const check of SSH_CHECKS) {
    test(
      check.name,
      async () => {
        if (server === undefined) {
          throw new Error('sshd did not start');
        }
        await check.run(server, createBunAdapters());
      },
      check.timeout,
    );
  }
});
