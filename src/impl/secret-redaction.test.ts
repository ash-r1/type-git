/**
 * Secrets a failed Git command can carry into a `GitError` and the audit events, against real Git:
 * a credential helper that prints a bare token (Git quotes it in a warning), an inline
 * `credential.helper` script, and a token in a URL query string.
 */

import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { lacksGitFeature } from '../../test/support/git-features.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import { type AuditEvent, GitError } from '../core/types.js';

const SECRET = 'tg-secret-7f3a';

// Git asks the credential helper only once it can speak HTTP to the server.
const NO_HTTP = lacksGitFeature('http', 'the credential helper line check over HTTP');

describe('secrets in errors and audit events', () => {
  let tempDir: string;
  let server: Server;
  let base: string;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-secrets-'));
    // Every request is refused, so Git asks the credential helper and then gives up.
    server = createServer((_request, response) => {
      response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="t"' });
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(tempDir, { recursive: true, force: true });
  });

  async function failWith(
    configOverrides: string[],
    url: string,
  ): Promise<{ error: GitError; events: AuditEvent[] }> {
    const events: AuditEvent[] = [];
    const git: GitContext = {
      runtime: createNodeAdapters(),
      home: tempDir,
      // Leave out the system configuration and its credential helpers (Git for Windows sets Git
      // Credential Manager there, which would wait for a sign-in), and clear any other helper.
      env: { GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', GIT_CONFIG_NOSYSTEM: '1' },
      configOverrides: ['credential.helper=', ...configOverrides],
      audit: { onAudit: (event) => events.push(event) },
    };
    const error = await tg.lsRemote(git, url).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return { error: error as GitError, events };
  }

  function expectHidden(error: GitError, events: AuditEvent[]): void {
    const reported = [
      error.message,
      String(error),
      JSON.stringify(error),
      inspect(error, { depth: 8 }),
      JSON.stringify(events),
    ];
    for (const text of reported) {
      expect(text).not.toContain(SECRET);
    }
  }

  it.skipIf(NO_HTTP)('hides a token a credential helper prints on a line of its own', async () => {
    const helper = join(tempDir, 'helper.sh');
    await writeFile(helper, `#!/bin/sh\necho username=u\necho password=p\necho ${SECRET}\n`);
    await chmod(helper, 0o755);
    // Git runs the helper through sh, which reads a backslash as an escape (use `/` on Windows)
    // and splits a path at its spaces (quote it).
    const { error, events } = await failWith(
      [`credential.helper=!'${helper.replaceAll('\\', '/')}'`],
      `${base}/r.git`,
    );
    // Git quotes the line it could not read; the reported copy hides it.
    expect(error.context.stderr).toContain('invalid credential line: ***');
    expectHidden(error, events);
  });

  it('hides the script of an inline credential helper', async () => {
    const { error, events } = await failWith(
      [`credential.helper=!f() { echo username=u; echo password=${SECRET}; }; f`],
      `${base}/r.git`,
    );
    expect(error.context.argv).toContain('credential.helper=!***');
    expectHidden(error, events);
  });

  it('hides a token in the query string of a URL', async () => {
    const { error, events } = await failWith([], `${base}/r.git?access_token=${SECRET}`);
    expect(error.context.argv?.at(-1)).toBe(`${base}/r.git?***`);
    expectHidden(error, events);
  });
});
