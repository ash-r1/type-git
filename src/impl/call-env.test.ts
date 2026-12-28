/**
 * A command function's per-call `env` reaches Git for that call only, over the context's `env`,
 * and leaves the variables type-git fixes for reading Git's output in place.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters, SpawnOptions } from '../core/adapters.js';
import type { CredentialConfig } from '../core/types.js';
import { GitError } from '../core/types.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

const IDENTITY = {
  GIT_AUTHOR_NAME: 'Context',
  GIT_AUTHOR_EMAIL: 'context@example.com',
  GIT_COMMITTER_NAME: 'Context',
  GIT_COMMITTER_EMAIL: 'context@example.com',
};

describe("a command function's env", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-call-env-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  const context = () => ({ runtime: createNodeAdapters(), env: IDENTITY });

  it('is laid over the context env for that call only', async () => {
    const repo = await tg.init(context(), join(tempDir, 'repo'));
    await tg.commit(repo, {
      message: 'call',
      allowEmpty: true,
      env: { GIT_AUTHOR_NAME: 'Call', GIT_COMMITTER_DATE: '2020-01-02T03:04:05Z' },
    });
    await tg.commit(repo, { message: 'later', allowEmpty: true });
    const [later, call] = await tg.log(repo);
    expect(call?.author.name).toBe('Call');
    expect(call?.committer.name).toBe('Context');
    expect(call?.committer.timestamp).toBe(Date.UTC(2020, 0, 2, 3, 4, 5) / 1000);
    expect(later?.author.name).toBe('Context');
  });

  it('reaches the Git a returned handle was created by, but not the handle', async () => {
    // Hides untracked files from status: a handle that kept the call's env would show none.
    const hiding = { GIT_CONFIG_PARAMETERS: "'status.showUntrackedFiles=no'" };
    const untracked = async (handle: tg.WorktreeRepo): Promise<number> => {
      await writeFile(join(handle.workdir, `new-${Math.random()}`), 'x');
      return (await tg.status(handle)).entries.filter((entry) => entry.index === '?').length;
    };

    const repo = await tg.init(context(), join(tempDir, 'repo'), {
      env: { GIT_CONFIG_PARAMETERS: "'init.defaultBranch=trunk'" },
    });
    // init.defaultBranch arrived in Git 2.28; older Git names the branch master.
    expect(await tg.branchCurrent(repo)).toBe(gitAtLeast(2, 28) ? 'trunk' : 'master');
    await tg.commit(repo, { message: 'one', allowEmpty: true });
    expect(await untracked(repo)).toBe(1);
    expect((await tg.status(repo, { env: hiding })).entries).toEqual([]);

    const inited = await tg.init(context(), join(tempDir, 'inited'), { env: hiding });
    expect(await untracked(inited)).toBe(1);
    const cloned = await tg.clone(context(), repo.workdir, join(tempDir, 'cloned'), {
      env: hiding,
    });
    expect(await untracked(cloned)).toBe(1);
    const added = await tg.worktreeAdd(repo, join(tempDir, 'added'), {
      branch: 'added',
      env: hiding,
    });
    expect(await untracked(added)).toBe(1);
  });

  it("keeps Git's messages untranslated for reading them", async (test) => {
    const repo = await tg.init(context(), join(tempDir, 'repo'));
    // Git's own message catalog, next to its exec path: <prefix>/libexec/git-core.
    const execPath = (await tg.raw(repo, ['--exec-path'])).stdout.trim();
    const env = {
      GIT_TEXTDOMAINDIR: join(execPath, '..', '..', 'share', 'locale'),
      LANGUAGE: 'de',
      LC_ALL: 'ja_JP.UTF-8',
      // LANGUAGE needs a locale other than C; LOCPATH names a host's own locale directory.
      ...(process.env.LOCPATH ? { LOCPATH: process.env.LOCPATH } : {}),
    };
    // raw() applies its env over type-git's settings, so it shows whether this Git translates.
    const translated = (await tg.raw(repo, ['commit', '-m', 'x'], { env })).stdout;
    if (/nothing to commit/.test(translated)) {
      test.skip();
    }
    const error = await tg.commit(repo, { message: 'x', env }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).context.stdout).toMatch(/nothing to commit/);
  });

  it.skipIf(process.platform === 'win32')('runs the editor the call names', async () => {
    const repo = await tg.init(context(), join(tempDir, 'repo'));
    const editor = join(tempDir, 'editor.sh');
    await writeFile(editor, '#!/bin/sh\necho "from editor" > "$1"\n', { mode: 0o755 });
    await tg.commit(repo, { allowEmpty: true, env: { GIT_EDITOR: editor } });
    const [head] = await tg.log(repo);
    expect(head?.subject).toBe('from editor');
  });

  it('keeps the credential plan made when the runner was created', async () => {
    const spawned: string[][] = [];
    const runtime = {
      exec: {
        getCapabilities: () => ({}),
        spawn: async (options: SpawnOptions) => {
          spawned.push([...options.argv]);
          return { stdout: 'abc\n', stderr: '', exitCode: 0, aborted: false };
        },
      },
      fs: {},
    } as unknown as RuntimeAdapters;
    const credential: CredentialConfig = { helper: 'store' };
    const repo = createWorktreeRepo(new CliRunner(runtime, { credential }), '/repo');
    credential.helper = 'cache';
    await tg.revParse(repo, 'HEAD');
    await tg.revParse(repo, 'HEAD', { env: { A: '1' } });
    expect(spawned.map((argv) => argv.filter((word) => word.startsWith('credential.')))).toEqual([
      ['credential.helper=store'],
      ['credential.helper=store'],
    ]);
  });
});
