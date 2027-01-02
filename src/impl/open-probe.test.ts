/**
 * How `openRepo` / `openAnyRepo` / `openBareRepo` probe a path and report a failed probe.
 */

import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters, SpawnOptions, SpawnResult } from '../core/adapters.js';
import { GitArgumentError, GitError } from '../core/types.js';

const DUBIOUS =
  "fatal: detected dubious ownership in repository at '/srv/repo'\n" +
  'To add an exception for this directory, call:\n\n' +
  '\tgit config --global --add safe.directory /srv/repo\n';
/** A line break for the path shapes that hold one; Windows refuses it in a name, so a space. */
const BREAK = process.platform === 'win32' ? ' ' : '\n';
const NOT_GIT_DIR = "fatal: not a git repository: '/srv/repo'\n";
const BARE_REFUSAL =
  "fatal: cannot use bare repository '/srv/repo' (safe.bareRepository is 'explicit')\n";

/** `text` as a regular expression that matches it literally. */
function literalPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fakeAdapters(respond: (options: SpawnOptions) => Partial<SpawnResult>): RuntimeAdapters {
  const node = createNodeAdapters();
  return {
    fs: node.fs,
    exec: {
      getCapabilities: () => node.exec.getCapabilities(),
      spawn: vi.fn(async (options: SpawnOptions) => ({
        stdout: '',
        stderr: '',
        exitCode: 0,
        aborted: false,
        ...respond(options),
      })),
    },
  };
}

describe('open probe failures', () => {
  it('keeps the first probe and its fatal line when both probes fail', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('safe.bareRepository=all')
        ? { stdout: 'true\n' }
        : options.argv.includes('-C')
          ? { exitCode: 128, stderr: BARE_REFUSAL }
          : { exitCode: 128, stderr: NOT_GIT_DIR },
    );
    const git = { runtime: adapters };

    const error = await tg.openAnyRepoEx(git, '/srv/repo').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GitError);
    expect(error).toMatchObject({
      kind: 'NonZeroExit',
      message:
        "cannot use bare repository '/srv/repo' (safe.bareRepository is 'explicit') (opening /srv/repo)",
      context: {
        gitDir: '/srv/repo',
        exitCode: 128,
        stderr: NOT_GIT_DIR,
        firstProbe: {
          argv: [
            '-C',
            '/srv/repo',
            'rev-parse',
            '--is-bare-repository',
            '--is-inside-git-dir',
            '--show-cdup',
            '--is-bare-repository',
            '--git-dir',
          ],
          exitCode: 128,
          stderr: BARE_REFUSAL,
        },
      },
    });
  });

  it('reports a refusal under explicit as Git words it in openRepo, with one process', async () => {
    // Git 2.38 to 2.44 refuse `<worktree>/.git` with the same line, so it does not say "bare".
    const adapters = fakeAdapters(() => ({ exitCode: 128, stderr: BARE_REFUSAL }));
    const git = { runtime: adapters };

    await expect(tg.openRepo(git, '/srv/repo')).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message:
        "cannot use bare repository '/srv/repo' (safe.bareRepository is 'explicit') (opening /srv/repo); if this is a bare repository, open it with openBareRepo (if it is the .git directory of a worktree, open the worktree directory)",
      context: { gitDir: '/srv/repo', exitCode: 128, stderr: BARE_REFUSAL },
    });
    // openAnyRepo retried by default before 0.12, so its message names the functions that open it.
    await expect(tg.openAnyRepo(git, '/srv/repo')).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message:
        "cannot use bare repository '/srv/repo' (safe.bareRepository is 'explicit') (opening /srv/repo); if this is a bare repository, open it with openBareRepo, or with openAnyRepoEx, which asks Git again with safe.bareRepository=all (if it is the .git directory of a worktree, open the worktree directory)",
    });
    expect(vi.mocked(adapters.exec.spawn)).toHaveBeenCalledTimes(2);
  });

  it('does not reopen a repository that Git refuses for its owner', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('-C') ? { exitCode: 128, stderr: DUBIOUS } : { stdout: 'true\n' },
    );
    const git = { runtime: adapters };

    await expect(tg.openAnyRepo(git, '/srv/repo')).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message: "detected dubious ownership in repository at '/srv/repo' (opening /srv/repo)",
      context: { stderr: DUBIOUS, firstProbe: { exitCode: 128, stderr: DUBIOUS } },
    });
    expect(vi.mocked(adapters.exec.spawn)).toHaveBeenCalledTimes(1);
  });

  it('reads the first probe in English when messages are localized', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('-C') ? { exitCode: 128, stderr: DUBIOUS } : { stdout: 'true\n' },
    );
    const git = { runtime: adapters, localizedMessages: true };

    await expect(tg.openAnyRepo(git, '/srv/repo')).rejects.toThrow('dubious ownership');
    const [first] = vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options);
    expect(first?.env?.GIT_TEXTDOMAINDIR).toBeDefined();
  });

  it('names the exit code when the first probe printed no fatal line', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('-C') ? { exitCode: 1 } : { exitCode: 128, stderr: NOT_GIT_DIR },
    );
    const git = { runtime: adapters };

    await expect(tg.openAnyRepo(git, '/srv/repo')).rejects.toMatchObject({
      message: 'Could not open /srv/repo (Git exited with code 1)',
      context: { firstProbe: { exitCode: 1, stderr: '' } },
    });
  });

  it('says Not a git repository only when Git says it found no repository', async () => {
    const cases = [
      {
        stderr: 'fatal: not a git repository (or any of the parent directories): .git\n',
        message:
          'Not a git repository: /srv/repo (fatal: not a git repository (or any of the parent directories): .git)',
        notRepository: true,
      },
      {
        stderr: "fatal: bad boolean config value 'nope' for 'core.filemode'\n",
        message: "bad boolean config value 'nope' for 'core.filemode' (opening /srv/repo)",
        notRepository: false,
      },
      {
        stderr: 'fatal: Expected git repo version <= 1, found 99\n',
        message: 'Expected git repo version <= 1, found 99 (opening /srv/repo)',
        notRepository: false,
      },
      {
        stderr: 'fatal: gitfile does not point to a valid repository: /srv/repo/.git\n',
        message: 'gitfile does not point to a valid repository: /srv/repo/.git (opening /srv/repo)',
        notRepository: false,
      },
    ];
    for (const { stderr, message, notRepository } of cases) {
      const git = { runtime: fakeAdapters(() => ({ exitCode: 128, stderr })) };
      for (const open of [tg.openRepo, tg.openBareRepo, tg.openAnyRepo, tg.openAnyRepoEx]) {
        const error = await open(git, '/srv/repo').catch((e: unknown) => e);
        expect(error).toBeInstanceOf(GitError);
        expect(error).toMatchObject({ kind: 'NonZeroExit', category: 'unknown', message });
        expect((error as GitError).isNotRepository()).toBe(notRepository);
      }
    }
  });

  it('names a short relative path that the reason holds by chance', async () => {
    const stderr = "fatal: bad boolean config value 'core' for 'core.filemode'\n";
    const git = { runtime: fakeAdapters(() => ({ exitCode: 128, stderr })) };

    await expect(tg.openRepo(git, 'core')).rejects.toMatchObject({
      message: "bad boolean config value 'core' for 'core.filemode' (opening core)",
    });
  });

  it('gives a refusal to enter the directory the permission category', async () => {
    const stderr = "fatal: cannot change to 'repo': Permission denied\n";
    const git = { runtime: fakeAdapters(() => ({ exitCode: 128, stderr })) };

    await expect(tg.openRepo(git, 'repo')).rejects.toMatchObject({
      kind: 'NonZeroExit',
      category: 'permission',
      message: "cannot change to 'repo': Permission denied",
    });
  });

  it('names the signal when the first probe was stopped without a fatal line', async () => {
    const git = { runtime: fakeAdapters(() => ({ exitCode: 143, signal: 'SIGTERM' })) };

    await expect(tg.openRepo(git, '/srv/repo')).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message: 'Could not open /srv/repo (Git was stopped by SIGTERM)',
    });
  });

  it('runs the --git-dir probe in the repository directory', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('safe.bareRepository=all')
        ? { stdout: 'true\n' }
        : options.argv.includes('-C')
          ? { exitCode: 128, stderr: BARE_REFUSAL }
          : { stdout: 'true\n' },
    );
    const git = { runtime: adapters };

    await tg.openAnyRepoEx(git, '/srv/repo.git');

    const calls = vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options);
    // The first probe, the ownership check without safe.bareRepository, and the --git-dir probe.
    const before = (argv: readonly string[]) => argv.slice(argv.indexOf('rev-parse') - 2);
    expect(calls.map((options) => [before(options.argv).slice(0, 2), options.cwd])).toEqual([
      [['-C', '/srv/repo.git'], '/srv/repo.git'],
      [['-C', '/srv/repo.git'], '/srv/repo.git'],
      [['--git-dir', '/srv/repo.git'], '/srv/repo.git'],
    ]);
    expect(calls[1]?.argv).toContain('safe.bareRepository=all');
  });

  it('opens a bare repository with one probe under safe.bareRepository=all', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('safe.bareRepository=all')
        ? { stdout: 'true\n' }
        : { exitCode: 128, stderr: BARE_REFUSAL },
    );
    const git = { runtime: adapters };

    const repo = await tg.openBareRepo(git, '/srv/repo.git');

    expect(repo.kind).toBe('bare');
    const calls = vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.argv.slice(-8)).toEqual([
      '-C',
      '/srv/repo.git',
      'rev-parse',
      '--is-bare-repository',
      '--is-inside-git-dir',
      '--show-cdup',
      '--is-bare-repository',
      '--git-dir',
    ]);
  });

  it('refuses a worktree as NotBareRepo with one probe', async () => {
    const adapters = fakeAdapters(() => ({ stdout: 'false\n' }));
    const git = { runtime: adapters };

    await expect(tg.openBareRepo(git, '/srv/repo')).rejects.toMatchObject({ kind: 'NotBareRepo' });
    expect(vi.mocked(adapters.exec.spawn)).toHaveBeenCalledTimes(1);
  });

  it('names the -c it ran in the first probe of openBareRepo', async () => {
    const git = { runtime: fakeAdapters(() => ({ exitCode: 128, stderr: NOT_GIT_DIR })) };

    await expect(tg.openBareRepo(git, '/srv/repo')).rejects.toMatchObject({
      kind: 'NonZeroExit',
      context: {
        firstProbe: {
          argv: [
            '-c',
            'safe.bareRepository=all',
            '-C',
            '/srv/repo',
            'rev-parse',
            '--is-bare-repository',
            '--is-inside-git-dir',
            '--show-cdup',
            '--is-bare-repository',
            '--git-dir',
          ],
        },
      },
    });
  });
});

describe('openAnyRepo runs one probe; openAnyRepoEx asks again', () => {
  it('skips the --git-dir probe and reports the first probe', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('-C') ? { exitCode: 128, stderr: DUBIOUS } : { stdout: 'true\n' },
    );
    const git = { runtime: adapters };

    const error = await tg.openAnyRepo(git, '/srv/repo').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GitError);
    expect(error).toMatchObject({
      kind: 'NonZeroExit',
      message: "detected dubious ownership in repository at '/srv/repo' (opening /srv/repo)",
      context: {
        gitDir: '/srv/repo',
        exitCode: 128,
        stderr: DUBIOUS,
        firstProbe: { exitCode: 128, stderr: DUBIOUS },
      },
    });
    expect(vi.mocked(adapters.exec.spawn)).toHaveBeenCalledTimes(1);
  });

  it('openAnyRepoEx runs the --git-dir probe after a refusal under explicit', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('safe.bareRepository=all')
        ? { stdout: 'true\n' }
        : options.argv.includes('-C')
          ? { exitCode: 128, stderr: BARE_REFUSAL }
          : { stdout: 'true\n' },
    );
    const git = { runtime: adapters };

    const repo = await tg.openAnyRepoEx(git, '/srv/repo.git');

    expect('workdir' in repo).toBe(false);
    expect(vi.mocked(adapters.exec.spawn)).toHaveBeenCalledTimes(3);
  });

  it('still opens a bare repository that Git discovers from inside', async () => {
    const adapters = fakeAdapters(() => ({ stdout: 'true\n' }));
    const git = { runtime: adapters };

    const repo = await tg.openAnyRepo(git, '/srv/repo.git');

    expect('workdir' in repo).toBe(false);
    expect(vi.mocked(adapters.exec.spawn)).toHaveBeenCalledTimes(1);
  });

  it('refuses a bare repository Git takes as owned by another user, with real Git', async (ctx) => {
    const git = { runtime: createNodeAdapters() };
    const version = (await tg.version(git)).split('.').map(Number);
    if ((version[0] ?? 0) < 2 || ((version[0] ?? 0) === 2 && (version[1] ?? 0) < 38)) {
      ctx.skip();
    }
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'type-git-probe-owner-')));
    try {
      const path = join(dir, 'bare.git');
      await tg.init(git, path, { bare: true });
      const global = join(dir, 'global-config');
      await writeFile(global, '');
      // Git's own test switch for the ownership check of safe.directory; the system and global
      // configuration (such as a CI image's `safe.directory=*`) are left out.
      const env = { GIT_TEST_ASSUME_DIFFERENT_OWNER: '1', GIT_CONFIG_GLOBAL: global };
      const opts = { env, ignoreSystemConfig: true };

      await expect(tg.openAnyRepo(git, path, opts)).rejects.toMatchObject({
        kind: 'NonZeroExit',
        message: expect.stringContaining('dubious ownership'),
      });
      await expect(tg.openBareRepo(git, path, opts)).rejects.toThrow('dubious ownership');
      // A `.git` file that Git cannot read gives another refusal first; it stands as well.
      await writeFile(join(path, '.git'), 'junk\n');
      await expect(tg.openAnyRepo(git, path, opts)).rejects.toThrow('invalid gitfile format');
      await rm(join(path, '.git'));
      // Under safe.bareRepository=explicit, Git refuses the bare repository before its owner.
      const explicit = {
        env: {
          ...env,
          GIT_CONFIG_COUNT: '1',
          GIT_CONFIG_KEY_0: 'safe.bareRepository',
          GIT_CONFIG_VALUE_0: 'explicit',
        },
        ignoreSystemConfig: true,
      };
      await expect(tg.openAnyRepoEx(git, path, explicit)).rejects.toThrow('dubious ownership');
      await expect(tg.openBareRepo(git, path, explicit)).rejects.toThrow('dubious ownership');
      await expect(tg.openUntrustedAnyRepo(git, path, opts)).rejects.toThrow('dubious ownership');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses a bare repository under safe.bareRepository=explicit with real Git', async (ctx) => {
    const git = { runtime: createNodeAdapters() };
    const version = (await tg.version(git)).split('.').map(Number);
    if ((version[0] ?? 0) < 2 || ((version[0] ?? 0) === 2 && (version[1] ?? 0) < 38)) {
      ctx.skip();
    }
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'type-git-probe-bare-')));
    try {
      const path = join(dir, 'bare.git');
      await tg.init(git, path, { bare: true });
      const env = {
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: 'safe.bareRepository',
        GIT_CONFIG_VALUE_0: 'explicit',
      };

      // The --git-dir probe is explicit, so openAnyRepoEx still opens the repository, and so
      // does openBareRepo, whose one probe sets safe.bareRepository=all.
      const opened = await tg.openAnyRepoEx(git, path, { env });
      expect('workdir' in opened).toBe(false);
      expect((await tg.openBareRepo(git, path, { env })).kind).toBe('bare');

      await expect(tg.openAnyRepo(git, path, { env })).rejects.toMatchObject({
        kind: 'NonZeroExit',
        message: expect.stringContaining("safe.bareRepository is 'explicit'"),
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('open of a directory inside a bare repository', () => {
  it('names the bare repository Git finds above the path, with real Git', async () => {
    const git = { runtime: createNodeAdapters() };
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'type-git-probe-inside-')));
    try {
      const bare = join(dir, 'bare.git');
      await tg.init(git, bare, { bare: true });
      const inside = join(bare, 'refs');
      // `git -C bare.git/refs` finds the repository above; the handle runs `--git-dir`, so it
      // names that repository, and a command on it works.
      const opened = [
        await tg.openBareRepo(git, inside),
        await tg.openAnyRepo(git, inside),
        await tg.openAnyRepoEx(git, inside),
      ];
      for (const repo of opened) {
        expect(repo).toMatchObject({ kind: 'bare', gitDir: bare });
        await expect(tg.branchList(repo as tg.BareRepo)).resolves.toEqual([]);
      }
      // The Git directory itself keeps the path as given.
      expect(await tg.openBareRepo(git, bare)).toMatchObject({ gitDir: bare });
      // A line break in the repository's path stays in the gitDir (Windows has no such names).
      const broken = join(dir, `a${BREAK}b.git`);
      await tg.init(git, broken, { bare: true });
      const inBroken = await tg.openBareRepo(git, join(broken, 'refs'));
      expect(inBroken).toMatchObject({ gitDir: broken });
      await expect(tg.branchList(inBroken)).resolves.toEqual([]);
      if (process.platform !== 'win32') {
        // A POSIX path may also hold a carriage return before the line break.
        const crlf = join(dir, 'c\r\nd.git');
        await tg.init(git, crlf, { bare: true });
        expect(await tg.openBareRepo(git, join(crlf, 'refs'))).toMatchObject({ gitDir: crlf });
      }

      const version = (await tg.version(git)).split('.').map(Number);
      if ((version[0] ?? 0) > 2 || ((version[0] ?? 0) === 2 && (version[1] ?? 0) >= 38)) {
        const env = {
          GIT_CONFIG_COUNT: '1',
          GIT_CONFIG_KEY_0: 'safe.bareRepository',
          GIT_CONFIG_VALUE_0: 'explicit',
        };
        for (const repo of [
          await tg.openBareRepo(git, inside, { env }),
          await tg.openAnyRepoEx(git, inside, { env }),
        ]) {
          expect(repo).toMatchObject({ kind: 'bare', gitDir: bare });
          await expect(tg.branchList(repo as tg.BareRepo)).resolves.toEqual([]);
        }
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('open of a Git directory with core.worktree', () => {
  it('opens it as the worktree Git runs in, with real Git', async () => {
    const git = { runtime: createNodeAdapters() };
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'type-git-probe-coreworktree-')));
    try {
      const work = join(dir, 'work');
      const gitDir = join(dir, 'sep.git');
      await mkdir(work);
      // A separate Git directory that names its worktree in core.worktree, as a submodule's
      // `<super>/.git/modules/<name>` does (without it, the directory is refused).
      await tg.raw(git, ['init', '-q', `--separate-git-dir=${gitDir}`, work]);
      await tg.raw(git, ['--git-dir', gitDir, 'config', 'core.worktree', work]);
      await writeFile(join(work, 'a.txt'), 'a');
      const repo = await tg.openRepo(git, gitDir);
      expect(repo.kind).toBe('worktree');
      const status = await tg.status(repo);
      expect(status.entries.map((entry) => entry.path)).toEqual(['a.txt']);
      expect((await tg.openAnyRepo(git, gitDir)).kind).toBe('worktree');

      // Without core.worktree, a directory inside a worktree's Git directory is refused, also when
      // the path holds a line break (which Git's --git-dir prints as it is).
      const broken = join(dir, `a${BREAK}w`);
      await tg.init(git, broken);
      // Through a symbolic link, Git prints the resolved directory, which is not above the path.
      await symlink(broken, join(dir, 'link'));
      for (const path of [
        join(broken, '.git'),
        join(broken, '.git', 'refs'),
        join(dir, 'link', '.git', 'refs'),
      ]) {
        await expect(tg.openRepo(git, path)).rejects.toThrow(/top-level directory/);
        await expect(tg.openAnyRepo(git, path)).rejects.toThrow(/top-level directory/);
      }

      // A worktree whose path holds a line break still opens from its core.worktree Git directory.
      const lined = join(dir, `b${BREAK}w`);
      const linedGitDir = join(dir, `c${BREAK}sep.git`);
      await mkdir(lined);
      await tg.raw(git, ['init', '-q', `--separate-git-dir=${linedGitDir}`, lined]);
      await tg.raw(git, ['--git-dir', linedGitDir, 'config', 'core.worktree', lined]);
      for (const path of [linedGitDir, join(linedGitDir, 'refs')]) {
        expect((await tg.openRepo(git, path)).kind, path).toBe('worktree');
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('removed open options', () => {
  const fns = ['openRepo', 'openBareRepo', 'openAnyRepo', 'openAnyRepoEx'] as const;

  it.each([
    true,
    false,
    0,
    'true',
    null,
  ])('refuses untrusted %j before running Git', async (value) => {
    for (const fn of [...fns, 'openUntrustedRepo'] as const) {
      const adapters = fakeAdapters(() => ({ stdout: 'true\n' }));
      const git = { runtime: adapters };

      await expect(
        // @ts-expect-error -- the option was removed; its type names the replacement
        tg[fn](git, '/srv/repo', { untrusted: value }),
      ).rejects.toThrow(
        new GitArgumentError(
          `${fn}: the untrusted option was removed; open the repository with openUntrustedRepo, ` +
            'openUntrustedBareRepo or openUntrustedAnyRepo, which make the same checks',
        ),
      );
      expect(vi.mocked(adapters.exec.spawn)).not.toHaveBeenCalled();
    }
  });

  it.each([true, false, 'false'])('refuses probeBare %j before running Git', async (value) => {
    for (const fn of fns) {
      const adapters = fakeAdapters(() => ({ stdout: 'true\n' }));
      const git = { runtime: adapters };

      await expect(
        // @ts-expect-error -- the option was removed; its type names the replacement
        tg[fn](git, '/srv/repo.git', { probeBare: value }),
      ).rejects.toThrow(`${fn}: the probeBare option was removed`);
      expect(vi.mocked(adapters.exec.spawn)).not.toHaveBeenCalled();
    }
  });

  it('refuses in the types each value but undefined, the message included', async () => {
    const git = { runtime: fakeAdapters(() => ({ stdout: 'false\n' })) };
    const refused = [
      // @ts-expect-error -- a removed option takes no value
      tg.openRepo(git, '/srv/repo', { untrusted: true }),
      // @ts-expect-error -- a removed option takes no value
      tg.openRepo(git, '/srv/repo', { untrusted: false }),
      tg.openRepo(git, '/srv/repo', {
        // @ts-expect-error -- the message names the replacement; it is not a value
        untrusted:
          'untrusted was removed: use openUntrustedRepo, openUntrustedBareRepo or openUntrustedAnyRepo',
      }),
      // @ts-expect-error -- a removed option takes no value
      tg.openBareRepo(git, '/srv/repo', { probeBare: true }),
      tg.openAnyRepo(git, '/srv/repo', {
        // @ts-expect-error -- the message names the replacement; it is not a value
        probeBare:
          'probeBare was removed: delete probeBare: false (now the default); for true, use openBareRepo or openAnyRepoEx',
      }),
    ];
    for (const open of refused) {
      await expect(open).rejects.toBeInstanceOf(GitArgumentError);
    }
    await expect(
      tg.openRepo(git, '/srv/repo', { untrusted: undefined, probeBare: undefined }),
    ).resolves.toMatchObject({ kind: 'worktree' });
  });
});

describe('open option errors', () => {
  it.each([
    ['openRepo', { ignoreSystemConfig: 'yes' }, 'openRepo: ignoreSystemConfig must be a boolean'],
    ['openBareRepo', { credential: 'store' }, 'openBareRepo: credential must be an object'],
    [
      'openAnyRepo',
      { credentialHelper: 'a\0b' },
      'openAnyRepo: credentialHelper must be a string without NUL',
    ],
    [
      'openRepo',
      { credentialHelper: 'store', credential: { helper: 'cache' } },
      'openRepo: credentialHelper and credential.helper name different helpers; set only one.',
    ],
    ['openRepo', { lfs: 'on' }, "openRepo: lfs must be 'enabled', 'disabled' or an object"],
    ['openRepo', { lfs: { skipSmudge: 'yes' } }, 'openRepo: lfs.skipSmudge must be a boolean'],
    [
      'openAnyRepo',
      { lfs: { skipDownload: 1 } },
      'openAnyRepo: lfs.skipDownload must be a boolean',
    ],
  ] as const)('%s names itself: %j', async (fn, opts, message) => {
    const adapters = fakeAdapters(() => ({ stdout: 'true\n' }));
    const git = { runtime: adapters };
    const open = {
      openRepo: tg.openRepo,
      openBareRepo: tg.openBareRepo,
      openAnyRepo: tg.openAnyRepo,
    }[fn];

    await expect(open(git, '/srv/repo.git', opts as never)).rejects.toThrow(
      new GitArgumentError(message),
    );
    expect(vi.mocked(adapters.exec.spawn)).not.toHaveBeenCalled();
  });
});

describe('inheritEnv validation when opening', () => {
  it.each([
    [{ remove: 'SSH_AUTH_SOCK' }, 'inheritEnv.remove must be an array of strings'],
    [['PATH', 1], 'inheritEnv must be an array of strings'],
    ['all', 'inheritEnv must be a boolean, an array of names, { add, remove } or a function'],
    [null, 'inheritEnv must be a boolean, an array of names, { add, remove } or a function'],
  ])('rejects %j before running Git', async (inheritEnv, message) => {
    const adapters = fakeAdapters(() => ({ stdout: 'true\n' }));
    const git = { runtime: adapters };

    await expect(tg.openRepo(git, '/srv/repo', { inheritEnv } as never)).rejects.toThrow(
      new GitArgumentError(message),
    );
    expect(vi.mocked(adapters.exec.spawn)).not.toHaveBeenCalled();
  });
});

describe('runner option shapes when opening', () => {
  it.each([
    [{ pathPrefix: '/opt/git/bin' }, 'pathPrefix must be an array of strings'],
    [{ pathPrefix: ['/opt/git/bin', 1] }, 'pathPrefix must be an array of strings'],
    [{ localizedMessages: 'false' }, 'localizedMessages must be a boolean'],
  ])('rejects %j before running Git', async (opts, message) => {
    const adapters = fakeAdapters(() => ({ stdout: 'true\n' }));
    const git = { runtime: adapters };

    await expect(tg.openRepo(git, '/srv/repo', opts as never)).rejects.toThrow(
      new GitArgumentError(message),
    );
    expect(vi.mocked(adapters.exec.spawn)).not.toHaveBeenCalled();
  });
});

describe('open of a Git directory that Git refuses from inside', () => {
  it('reports NotBareRepo from openBareRepo, whose one probe Git does not refuse', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('safe.bareRepository=all')
        ? { stdout: 'false\n' }
        : options.argv.includes('-C')
          ? { exitCode: 128, stderr: BARE_REFUSAL }
          : { stdout: 'false\n' },
    );
    const git = { runtime: adapters };

    await expect(tg.openBareRepo(git, '/srv/repo/.git')).rejects.toMatchObject({
      kind: 'NotBareRepo',
    });
    expect(vi.mocked(adapters.exec.spawn)).toHaveBeenCalledTimes(1);
    await expect(tg.openAnyRepoEx(git, '/srv/repo/.git')).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message: expect.stringContaining('Not an openable repository: /srv/repo/.git'),
    });
  });

  it.skipIf(process.platform === 'win32')(
    'refuses <worktree>/.git under safe.bareRepository=explicit with real Git',
    async (ctx) => {
      const git = { runtime: createNodeAdapters() };
      const env = {
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: 'safe.bareRepository',
        GIT_CONFIG_VALUE_0: 'explicit',
      };
      const dir = await realpath(await mkdtemp(join(tmpdir(), 'type-git-probe-gitdir-')));
      try {
        await tg.init(git, join(dir, 'work'));
        const gitDir = join(dir, 'work', '.git');
        // Newer Git lets `-C <worktree>/.git` through; then the path opens as before.
        const probe = await tg.raw(git, ['-C', gitDir, 'rev-parse', '--is-bare-repository'], {
          env,
        });
        if (probe.exitCode === 0) {
          ctx.skip();
        }
        await expect(tg.openAnyRepoEx(git, gitDir, { env })).rejects.toMatchObject({
          kind: 'NonZeroExit',
          message: expect.stringContaining(`Not an openable repository: ${gitDir}`),
        });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );

  it('refuses <worktree>/.git when the -C probe fails, with real Git', async () => {
    const git = { runtime: createNodeAdapters() };
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'type-git-probe-env-')));
    try {
      await tg.init(git, join(dir, 'work'));
      const gitDir = join(dir, 'work', '.git');
      // `GIT_DIR` stops `git -C`; the refusal stands, without a `--git-dir` probe.
      const env = { GIT_DIR: join(dir, 'missing') };

      const error = await tg.openAnyRepoEx(git, gitDir, { env }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect(error).toMatchObject({
        kind: 'NonZeroExit',
        message: expect.stringContaining(`Not a git repository: ${gitDir} (fatal: `),
        context: { exitCode: 128, firstProbe: { exitCode: 128 } },
      });

      await expect(tg.openAnyRepo(git, gitDir, { env })).rejects.toMatchObject({
        kind: 'NonZeroExit',
        message: expect.stringContaining(`Not a git repository: ${gitDir} (fatal: `),
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('fails instead of returning a worktree at the Git directory', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('safe.bareRepository=all')
        ? { stdout: 'false\n' }
        : options.argv.includes('-C')
          ? { exitCode: 128, stderr: BARE_REFUSAL }
          : { stdout: 'false\n' },
    );
    const git = { runtime: adapters };

    await expect(tg.openAnyRepoEx(git, '/srv/repo/.git')).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message:
        "Not an openable repository: /srv/repo/.git (fatal: cannot use bare repository '/srv/repo' (safe.bareRepository is 'explicit'))",
      context: {
        exitCode: 128,
        stderr: BARE_REFUSAL,
        firstProbe: { exitCode: 128, stderr: BARE_REFUSAL },
      },
    });
  });
});

describe('open with a relative path', () => {
  const originalCwd = process.cwd();
  let base: string;

  beforeEach(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-open-relative-')));
    process.chdir(base);
  });

  afterEach(async () => {
    process.chdir(originalCwd);
    await rm(base, { recursive: true, force: true });
  });

  it('opens worktree and bare repositories relative to the caller directory', async () => {
    const git = { runtime: createNodeAdapters() };
    await tg.init(git, 'work');
    await tg.init(git, 'bare.git', { bare: true });

    const worktree = await tg.openRepo(git, 'work');
    const bare = await tg.openBareRepo(git, 'bare.git');

    expect((await tg.raw(worktree, ['rev-parse', '--is-inside-work-tree'])).stdout.trim()).toBe(
      'true',
    );
    expect((await tg.raw(bare, ['rev-parse', '--is-bare-repository'])).stdout.trim()).toBe('true');
  });

  it('resolves relative arguments of an absolute bare repository inside the repository', async () => {
    const git = { runtime: createNodeAdapters() };
    await tg.init(git, 'bare.git', { bare: true });
    await writeFile(join(base, 'file.txt'), 'caller directory\n');
    await writeFile(join(base, 'bare.git', 'file.txt'), 'repository directory\n');

    const byAbsolute = await tg.openBareRepo(git, join(base, 'bare.git'));
    const byRelative = await tg.openBareRepo(git, 'bare.git');
    const hash = async (repo: typeof byAbsolute): Promise<string> =>
      (await tg.raw(repo, ['hash-object', 'file.txt'])).stdout.trim();

    // Same rule as worktrees: an absolute repository path is also the working directory.
    expect(await hash(byAbsolute)).toBe(
      (
        await tg.raw(byAbsolute, ['hash-object', '--stdin'], { stdin: 'repository directory\n' })
      ).stdout.trim(),
    );
    expect(await hash(byRelative)).toBe(
      (
        await tg.raw(byRelative, ['hash-object', '--stdin'], { stdin: 'caller directory\n' })
      ).stdout.trim(),
    );
  });
});

describe('open with an absolute path that is not a directory', () => {
  let base: string;

  beforeEach(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-open-missing-')));
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('reports a missing directory as Git does, not as a spawn failure', async () => {
    const git = { runtime: createNodeAdapters() };
    const missing = join(base, 'missing');

    for (const open of [tg.openRepo, tg.openBareRepo, tg.openAnyRepo]) {
      const error = await open(git, missing).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect(error).toMatchObject({
        kind: 'NonZeroExit',
        message: `cannot change to '${missing}': No such file or directory`,
        context: {
          argv: expect.arrayContaining(['-C', missing, 'rev-parse', '--is-bare-repository']),
          workdir: missing,
        },
      });
    }
  });

  it("leads with Git's reason for a repository whose configuration is broken", async () => {
    const git = { runtime: createNodeAdapters() };
    const repo = join(base, 'broken');
    await tg.init(git, repo);
    await writeFile(join(repo, '.git', 'config'), '[core\n');

    for (const open of [tg.openRepo, tg.openBareRepo, tg.openAnyRepo, tg.openAnyRepoEx]) {
      const error = await open(git, repo).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect(error).toMatchObject({ kind: 'NonZeroExit', category: 'unknown' });
      expect((error as GitError).message).toMatch(
        new RegExp(
          `^bad config line 1 in file \\.git/config \\(opening ${literalPattern(repo)}\\)$`,
        ),
      );
      expect((error as GitError).isNotRepository()).toBe(false);
    }
  });

  it('reports a file as not a directory', async () => {
    const git = { runtime: createNodeAdapters() };
    const file = join(base, 'file.txt');
    await writeFile(file, 'not a repository\n');

    // Git names the reason on POSIX; on Windows, where the file cannot be the working directory,
    // type-git words it the same way from the file system adapter.
    const reason = 'Not a directory';
    const error = await tg.openRepo(git, file).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect(error).toMatchObject({ kind: 'NonZeroExit', context: { workdir: file } });
    const prefix = `cannot change to '${file}': `;
    expect((error as GitError).message.startsWith(prefix)).toBe(true);
    expect((error as GitError).message.slice(prefix.length)).toEqual(reason);
  });

  it.skipIf(process.platform === 'win32')(
    'reports a file partway along the path as not a directory',
    async () => {
      const git = { runtime: createNodeAdapters() };
      const file = join(base, 'file.txt');
      await writeFile(file, 'not a repository\n');

      // Git's -C also says `Not a directory` when a file sits partway along the path.
      const below = join(file, 'sub');
      await expect(tg.openRepo(git, below)).rejects.toMatchObject({
        kind: 'NonZeroExit',
        message: `cannot change to '${below}': Not a directory`,
      });
    },
  );

  /** Node adapters whose spawn fails as `spawn git ENOENT` (or `message`) when started in `cwd`. */
  function failingIn(
    cwd: string,
    fs?: Partial<RuntimeAdapters['fs']>,
    message = 'spawn git ENOENT',
  ): RuntimeAdapters {
    const node = createNodeAdapters();
    return {
      // Keep the adapter's prototype methods (`exists`, ...) and override only `fs`'s.
      fs: Object.assign(Object.create(node.fs) as RuntimeAdapters['fs'], fs),
      exec: {
        getCapabilities: () => node.exec.getCapabilities(),
        spawn: (options: SpawnOptions, handlers) =>
          options.cwd === cwd
            ? Promise.reject(new Error(message))
            : node.exec.spawn(options, handlers),
      },
    };
  }

  it('reads the Deno wording of a missing working directory', async () => {
    const missing = join(base, 'missing');
    const git = {
      runtime: failingIn(missing, undefined, `Failed to spawn 'git': No such cwd '${missing}'`),
    };

    await expect(tg.openRepo(git, missing)).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message: `cannot change to '${missing}': No such file or directory`,
    });
  });

  it('tells a file that reads as a directory, as on Windows, without starting Git', async () => {
    const file = join(base, 'file.txt');
    await writeFile(file, 'not a repository\n');
    // Windows resolves `<file>/.` to the file itself, so it exists.
    const exists = vi.fn(async (path: string) => path === file || path === `${file}/.`);
    const readFile = vi.fn(async () => 'not read');
    const git = { runtime: failingIn(file, { exists, readFile }) };

    for (const open of [tg.openRepo, tg.openBareRepo, tg.openAnyRepo]) {
      await expect(open(git, file)).rejects.toMatchObject({
        kind: 'NonZeroExit',
        message: `cannot change to '${file}': Not a directory`,
        context: {
          argv: expect.arrayContaining(['-C', file, 'rev-parse', '--is-bare-repository']),
          workdir: file,
        },
      });
    }
    expect(exists).toHaveBeenCalledWith(`${file}/.`);
    // The file is told from a directory without reading it.
    expect(readFile).not.toHaveBeenCalled();
  });

  it('keeps SpawnFailed for a file when the adapter has no isDirectory', async () => {
    const file = join(base, 'file.txt');
    await writeFile(file, 'not a repository\n');
    const exists = vi.fn(async (path: string) => path === file || path === `${file}/.`);
    const git = { runtime: failingIn(file, { exists, isDirectory: undefined }) };

    await expect(tg.openRepo(git, file)).rejects.toMatchObject({ kind: 'SpawnFailed' });
  });

  it('keeps SpawnFailed for an empty directory it could not start in', async () => {
    const empty = join(base, 'empty');
    await mkdir(empty);
    const git = { runtime: failingIn(empty) };

    await expect(tg.openRepo(git, empty)).rejects.toMatchObject({ kind: 'SpawnFailed' });
  });

  it('keeps SpawnFailed when Git can change to the directory it could not start in', async () => {
    // Git started without the working directory changes to it, so the start failure had
    // another cause.
    const git = { runtime: failingIn(base) };

    await expect(tg.openRepo(git, base)).rejects.toMatchObject({
      kind: 'SpawnFailed',
      message: 'spawn git ENOENT',
    });
  });

  it('keeps SpawnFailed when Git itself cannot start', async () => {
    const git = {
      runtime: createNodeAdapters(),
      gitBinary: join(base, 'no-such-git'),
    };

    await expect(tg.openRepo(git, base)).rejects.toMatchObject({ kind: 'SpawnFailed' });
  });

  it('ignores error codes that only appear in the program path', async () => {
    // `spawn <program> ENOENT` names the program, here inside a directory called ENOTDIR.
    const git = {
      runtime: createNodeAdapters(),
      gitBinary: join(base, 'ENOTDIR', 'no-such-git'),
    };

    await expect(tg.openRepo(git, base)).rejects.toMatchObject({ kind: 'SpawnFailed' });
  });

  it('keeps the error code when the program is named like one', async () => {
    // Node reports `spawn ENOENT ENOENT`: only the program's mention is ignored.
    const git = {
      runtime: createNodeAdapters(),
      gitBinary: 'ENOENT',
    };
    const missing = join(base, 'missing');

    await expect(tg.openRepo(git, missing)).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message: `cannot change to '${missing}': No such file or directory`,
    });
    await expect(tg.openRepo(git, base)).rejects.toMatchObject({ kind: 'SpawnFailed' });
  });

  it.skipIf(process.platform === 'win32')(
    'keeps SpawnFailed when the program path, not the repository, has a file along it',
    async () => {
      const file = join(base, 'file.txt');
      await writeFile(file, 'not a directory\n');
      const git = {
        runtime: createNodeAdapters(),
        gitBinary: join(file, 'git'),
      };

      await expect(tg.openRepo(git, base)).rejects.toMatchObject({ kind: 'SpawnFailed' });
    },
  );

  it('reports a directory that may not be entered as Git does, not as a spawn failure', async () => {
    const node = createNodeAdapters();
    const locked = join(base, 'locked');
    await mkdir(locked);
    const git = {
      runtime: {
        // As for a directory without search permission: it exists, but nothing inside is reachable.
        fs: { ...node.fs, exists: async (path: string) => path === locked },
        exec: {
          getCapabilities: () => node.exec.getCapabilities(),
          spawn: () => Promise.reject(new Error('spawn git EACCES')),
        },
      },
    };

    for (const open of [tg.openRepo, tg.openBareRepo, tg.openAnyRepo, tg.openAnyRepoEx]) {
      await expect(open(git, locked)).rejects.toMatchObject({
        kind: 'NonZeroExit',
        category: 'permission',
        message: `cannot change to '${locked}': Permission denied`,
        context: { workdir: locked },
      });
    }
    // A usable directory: the Git binary itself may not run.
    await expect(
      tg.openRepo({ ...git, runtime: { ...git.runtime, fs: node.fs } }, base),
    ).rejects.toMatchObject({ kind: 'SpawnFailed', message: 'spawn git EACCES' });
  });

  it('keeps SpawnFailed for a start failure other than a missing or non-directory path', async () => {
    const node = createNodeAdapters();
    const git = {
      runtime: {
        fs: node.fs,
        exec: {
          getCapabilities: () => node.exec.getCapabilities(),
          spawn: () => Promise.reject(new Error('spawn git EACCES')),
        },
      },
    };

    // A path below an unsearchable directory also reads as missing to fs.exists().
    await expect(tg.openRepo(git, join(base, 'missing'))).rejects.toMatchObject({
      kind: 'SpawnFailed',
      message: 'spawn git EACCES',
    });
  });
});
