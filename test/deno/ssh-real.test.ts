/**
 * Transfers over a real OpenSSH client and server with the Deno adapters: the checks of
 * `test/support/ssh-server.ts` (clone, fetch, push, aborts that leave no process behind, a shared
 * connection, ssh's failures), one step each. Skipped without `sshd` unless
 * `TYPE_GIT_REQUIRE_SSHD=true`, and on Windows.
 * Run with: deno test --allow-run --allow-read --allow-write --allow-env --allow-net
 *   --config deno.json test/deno/ssh-real.test.ts
 */

import { createDenoAdapters } from '../../src/adapters/deno/index.ts';
import { findSshd, SSH_CHECKS, startSshServer } from '../support/ssh-server.ts';

Deno.test({
  name: 'Deno: transfers over a real OpenSSH server',
  ignore: findSshd() === undefined,
  // sshd and the shared ssh connection outlive single steps; `stop` ends what the server started.
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const server = await startSshServer();
    if (server === undefined) {
      throw new Error('sshd did not start');
    }
    try {
      for (const check of SSH_CHECKS) {
        const passed = await t.step(check.name, () =>
          withTimeout(check.run(server, createDenoAdapters()), check.timeout, check.name),
        );
        // A step that timed out keeps running (a promise cannot be stopped), and would make the
        // steps after it fail for its sake: stop at the first failure.
        if (!passed) {
          break;
        }
      }
    } finally {
      await server.stop();
    }
  },
});

async function withTimeout(run: Promise<void>, ms: number, name: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      run,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${name}: timed out after ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
