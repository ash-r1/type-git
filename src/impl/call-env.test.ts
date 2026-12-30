/**
 * A command function's per-call `env` reaches Git for that call only, over the context's `env`,
 * and leaves the variables type-git fixes for reading Git's output in place.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { compileCatalog, compileLocale, REQUIRE_LOCALEDEF } from '../../test/support/gettext.js';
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

  it("gives way to the handle's home, and puts its pathPrefix before the call's PATH", async () => {
    const homes = { handle: join(tempDir, 'home-handle'), call: join(tempDir, 'home-call') };
    for (const [name, dir] of Object.entries(homes)) {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, '.gitconfig'), `[user]\n\tname = ${name}\n`);
    }
    await tg.init(context(), join(tempDir, 'repo'));
    const prefix = join(tempDir, 'bin-handle');
    const repo = await tg.openRepo(context(), join(tempDir, 'repo'), {
      home: homes.handle,
      pathPrefix: [prefix],
    });
    expect(await tg.configGet(repo, 'user.name', { env: { HOME: homes.call } })).toBe('handle');
    if (process.platform === 'win32') {
      return;
    }
    // An editor named on both directories runs from the prefix; one only on the call's PATH
    // still runs, so the call's PATH is kept behind the prefix.
    const callBin = join(tempDir, 'bin-call');
    for (const [dir, editors] of [
      [prefix, { 'tg-both': 'from prefix' }],
      [callBin, { 'tg-both': 'from call', 'tg-call': 'from call only' }],
    ] as const) {
      await mkdir(dir, { recursive: true });
      for (const [name, text] of Object.entries(editors)) {
        await writeFile(join(dir, name), `#!/bin/sh\necho "${text}" > "$1"\n`, { mode: 0o755 });
      }
    }
    const path = `${callBin}:${process.env.PATH ?? ''}`;
    await tg.commit(repo, { allowEmpty: true, env: { PATH: path, GIT_EDITOR: 'tg-both' } });
    await tg.commit(repo, { allowEmpty: true, env: { PATH: path, GIT_EDITOR: 'tg-call' } });
    expect((await tg.log(repo)).map((entry) => entry.subject)).toEqual([
      'from call only',
      'from prefix',
    ]);
  });

  it("keeps Git's messages untranslated for reading them", async (test) => {
    // A locale and a catalog of the test's own, as in localized-messages.test.ts: Linux only.
    const locales = compileLocale();
    if (locales === undefined) {
      if (REQUIRE_LOCALEDEF && process.platform === 'linux') {
        throw new Error('TYPE_GIT_REQUIRE_LOCALEDEF=true but `localedef` failed: install locales');
      }
      test.skip();
      return;
    }
    try {
      const repo = await tg.init(context(), join(tempDir, 'repo'));
      const catalogDir = join(tempDir, 'textdomain', 'en', 'LC_MESSAGES');
      await mkdir(catalogDir, { recursive: true });
      await writeFile(
        join(catalogDir, 'git.mo'),
        compileCatalog({
          'nothing to commit (create/copy files and use "git add" to track)\n': 'TRANSLATED\n',
          'nothing to commit\n': 'TRANSLATED\n',
        }),
      );
      const env = {
        GIT_TEXTDOMAINDIR: join(tempDir, 'textdomain'),
        LOCPATH: locales,
        LC_ALL: 'en_US.UTF-8',
        LANGUAGE: 'en',
      };
      // raw() applies its env over type-git's settings, so it shows whether this Git translates.
      const control = await tg.raw(repo, ['commit', '-m', 'x'], { env });
      if (!/TRANSLATED/.test(control.stdout)) {
        // A Git built without gettext; CI requires one that translates.
        expect(REQUIRE_LOCALEDEF, control.stdout).toBe(false);
        test.skip();
        return;
      }
      const error = await tg.commit(repo, { message: 'x', env }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).context.stdout).toMatch(/nothing to commit/);
    } finally {
      await rm(locales, { recursive: true, force: true });
    }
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

  it('reads a progress callback getter once for the argv and the runner', async () => {
    const spawned: string[][] = [];
    const runtime = {
      exec: {
        getCapabilities: () => ({}),
        spawn: async (options: SpawnOptions) => {
          spawned.push([...options.argv]);
          return { stdout: '', stderr: '', exitCode: 0, aborted: false };
        },
      },
      fs: {},
    } as unknown as RuntimeAdapters;
    const repo = createWorktreeRepo(new CliRunner(runtime), '/repo');
    let reads = 0;
    const callOptions = {
      get onProgress() {
        reads += 1;
        return reads === 1 ? () => undefined : undefined;
      },
    };
    await tg.restore(repo, ['a'], callOptions);
    expect(reads).toBe(1);
    await tg
      .submoduleAdd(repo, 'https://example.test/s.git', 'sub', callOptions)
      .catch(() => undefined);
    expect(reads).toBe(2);
    expect(spawned.find((argv) => argv.includes('restore'))).toContain('--progress');
  });

  it('reads the progress option and callbacks once in switch, checkout, merge, restore and transfers', async () => {
    const spawned: string[][] = [];
    const runtime = {
      exec: {
        getCapabilities: () => ({}),
        spawn: async (spawnOptions: SpawnOptions) => {
          spawned.push([...spawnOptions.argv]);
          return { stdout: '', stderr: '', exitCode: 0, aborted: false };
        },
      },
      fs: {},
    } as unknown as RuntimeAdapters;
    const repo = createWorktreeRepo(new CliRunner(runtime), '/repo');
    const reads = { progress: 0, onProgress: 0, onLfsProgress: 0 };
    const calls = {
      get progress() {
        reads.progress += 1;
        return reads.progress === 1 ? undefined : false;
      },
      get onProgress() {
        reads.onProgress += 1;
        return reads.onProgress === 1 ? () => undefined : undefined;
      },
      get onLfsProgress() {
        reads.onLfsProgress += 1;
        return undefined;
      },
    };
    const run: [string, () => Promise<unknown>][] = [
      ['switch', () => tg.switch(repo, 'main', calls)],
      ['checkout', () => tg.checkout(repo, 'main', calls)],
      ['checkout', () => tg.checkout(repo, ['a'], calls)],
      ['merge', () => tg.merge(repo, 'topic', calls)],
      ['restore', () => tg.restore(repo, ['a'], calls)],
      ['fetch', () => tg.fetch(repo, calls)],
      ['pull', () => tg.pull(repo, calls)],
      ['push', () => tg.push(repo, calls)],
    ];
    for (const [command, call] of run) {
      reads.progress = 0;
      reads.onProgress = 0;
      reads.onLfsProgress = 0;
      spawned.length = 0;
      await call();
      expect(reads, command).toEqual({ progress: 1, onProgress: 1, onLfsProgress: 1 });
      expect(
        spawned.find((argv) => argv.includes(command)),
        command,
      ).toContain('--progress');
    }
  });

  it('keeps run options read through a getter when it hides the env', async () => {
    const repo = await tg.init(context(), join(tempDir, 'repo'));
    await tg.commit(repo, { message: 'one', allowEmpty: true });
    class Options {
      get signal(): AbortSignal {
        return AbortSignal.abort();
      }
      readonly env = { GIT_TRACE: '0' };
    }
    await expect(tg.branchCurrent(repo, new Options())).rejects.toMatchObject({ kind: 'Aborted' });
    await expect(tg.stashList(repo, new Options())).rejects.toMatchObject({ kind: 'Aborted' });
    await expect(tg.configGet(repo, 'user.name', new Options())).rejects.toMatchObject({
      kind: 'Aborted',
    });
  });

  it('reads run options with the options object as the getter receiver', async () => {
    const repo = await tg.init(context(), join(tempDir, 'repo'));
    await tg.commit(repo, { message: 'one', allowEmpty: true });
    class Options {
      readonly #controller = new AbortController();
      get signal(): AbortSignal {
        return this.#controller.signal;
      }
      readonly env = { GIT_TRACE: '0' };
    }
    expect(await tg.branchCurrent(repo, new Options())).not.toBeNull();
    await tg.stashList(repo, new Options());
    expect(await tg.configGet(repo, 'core.bare', new Options())).toBe('false');
  });

  it('reaches Git in branchCopy() and branchUnsetUpstream()', async () => {
    const repo = await tg.init(context(), join(tempDir, 'repo'));
    await tg.commit(repo, { message: 'one', allowEmpty: true });
    const main = (await tg.branchCurrent(repo)) ?? 'main';
    await tg.branchCreate(repo, 'feature');
    await tg.branchCopy(repo, 'feature', 'copied', {
      env: { GIT_COMMITTER_NAME: 'Call', GIT_COMMITTER_EMAIL: 'call@example.com' },
    });
    const reflog = await tg.raw(repo, ['reflog', 'show', '--format=%gn', 'refs/heads/copied']);
    expect(reflog.stdout.trim().split('\n').at(0)).toBe('Call');

    await tg.branchSetUpstream(repo, main, 'feature');
    const trace = join(tempDir, 'trace');
    await tg.branchUnsetUpstream(repo, main, { env: { GIT_TRACE: trace } });
    expect(await readFile(trace, 'utf8')).toContain('--unset-upstream');
    const merge = await tg.raw(repo, ['config', `branch.${main}.merge`]);
    expect(merge.exitCode).toBe(1);
  });

  it('reaches Git in logLineRange()', async () => {
    const repo = await tg.init(context(), join(tempDir, 'repo'));
    await writeFile(join(repo.workdir, 'a.txt'), 'one\ntwo\n');
    await tg.add(repo, 'a.txt');
    await tg.commit(repo, { message: 'one' });
    const trace = join(tempDir, 'trace');
    const commits = await tg.logLineRange(repo, '1,2:a.txt', { env: { GIT_TRACE: trace } });
    expect(commits).toHaveLength(1);
    expect(await readFile(trace, 'utf8')).toContain('-L1,2:a.txt');
  });
});
