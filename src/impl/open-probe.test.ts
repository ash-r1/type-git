/**
 * How `open` / `openRaw` / `openBare` probe a path and report a failed probe.
 */

import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters, SpawnOptions, SpawnResult } from '../core/adapters.js';
import { GitError } from '../core/types.js';
import { createGitSync } from './git-impl.js';

const DUBIOUS =
  "fatal: detected dubious ownership in repository at '/srv/repo'\n" +
  'To add an exception for this directory, call:\n\n' +
  '\tgit config --global --add safe.directory /srv/repo\n';
const NOT_GIT_DIR = "fatal: not a git repository: '/srv/repo'\n";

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
      options.argv.includes('-C')
        ? { exitCode: 128, stderr: DUBIOUS }
        : { exitCode: 128, stderr: NOT_GIT_DIR },
    );
    const git = createGitSync({ adapters });

    const error = await git.open('/srv/repo').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GitError);
    expect(error).toMatchObject({
      kind: 'NonZeroExit',
      message:
        "Not a git repository: /srv/repo (fatal: detected dubious ownership in repository at '/srv/repo')",
      context: {
        gitDir: '/srv/repo',
        exitCode: 128,
        stderr: NOT_GIT_DIR,
        firstProbe: {
          argv: ['-C', '/srv/repo', 'rev-parse', '--is-bare-repository'],
          exitCode: 128,
          stderr: DUBIOUS,
        },
      },
    });
  });

  it('leaves the message unchanged when the first probe printed no fatal line', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('-C') ? { exitCode: 1 } : { exitCode: 128, stderr: NOT_GIT_DIR },
    );
    const git = createGitSync({ adapters });

    await expect(git.openRaw('/srv/repo')).rejects.toMatchObject({
      message: 'Not a git repository: /srv/repo',
      context: { firstProbe: { exitCode: 1, stderr: '' } },
    });
  });

  it('runs the --git-dir probe in the repository directory', async () => {
    const adapters = fakeAdapters((options) =>
      options.argv.includes('-C') ? { exitCode: 128, stderr: DUBIOUS } : { stdout: 'true\n' },
    );
    const git = createGitSync({ adapters });

    await git.openBare('/srv/repo.git');

    const calls = vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options);
    expect(calls.map((options) => [options.argv.slice(1, 3), options.cwd])).toEqual([
      [['-C', '/srv/repo.git'], '/srv/repo.git'],
      [['--git-dir', '/srv/repo.git'], '/srv/repo.git'],
    ]);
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
    const git = createGitSync({ adapters: createNodeAdapters() });
    await git.init('work');
    await git.init('bare.git', { bare: true });

    const worktree = await git.open('work');
    const bare = await git.openBare('bare.git');

    expect((await worktree.raw(['rev-parse', '--is-inside-work-tree'])).stdout.trim()).toBe('true');
    expect((await bare.raw(['rev-parse', '--is-bare-repository'])).stdout.trim()).toBe('true');
  });

  it('resolves relative arguments of an absolute bare repository inside the repository', async () => {
    const git = createGitSync({ adapters: createNodeAdapters() });
    await git.init('bare.git', { bare: true });
    await writeFile(join(base, 'file.txt'), 'caller directory\n');
    await writeFile(join(base, 'bare.git', 'file.txt'), 'repository directory\n');

    const byAbsolute = await git.openBare(join(base, 'bare.git'));
    const byRelative = await git.openBare('bare.git');
    const hash = async (repo: typeof byAbsolute): Promise<string> =>
      (await repo.raw(['hash-object', 'file.txt'])).stdout.trim();

    // Same rule as worktrees: an absolute repository path is also the working directory.
    expect(await hash(byAbsolute)).toBe(
      (
        await byAbsolute.raw(['hash-object', '--stdin'], { stdin: 'repository directory\n' })
      ).stdout.trim(),
    );
    expect(await hash(byRelative)).toBe(
      (
        await byRelative.raw(['hash-object', '--stdin'], { stdin: 'caller directory\n' })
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

  it('reports a missing directory as not a repository, not as a spawn failure', async () => {
    const git = createGitSync({ adapters: createNodeAdapters() });
    const missing = join(base, 'missing');

    for (const open of [git.open, git.openBare, git.openRaw]) {
      const error = await open.call(git, missing).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GitError);
      expect(error).toMatchObject({
        kind: 'NonZeroExit',
        message: `Not a git repository: ${missing} (cannot change to '${missing}': No such file or directory)`,
        context: {
          argv: expect.arrayContaining(['-C', missing, 'rev-parse', '--is-bare-repository']),
          workdir: missing,
        },
      });
    }
  });

  // Windows reports a file used as the working directory as ENOENT, like a missing program.
  it.skipIf(process.platform === 'win32')('reports a file as not a directory', async () => {
    const git = createGitSync({ adapters: createNodeAdapters() });
    const file = join(base, 'file.txt');
    await writeFile(file, 'not a repository\n');

    await expect(git.open(file)).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message: `Not a git repository: ${file} (cannot change to '${file}': Not a directory)`,
    });
    // Git's -C also says `Not a directory` when a file sits partway along the path.
    const below = join(file, 'sub');
    await expect(git.open(below)).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message: `Not a git repository: ${below} (cannot change to '${below}': Not a directory)`,
    });
  });

  it('keeps SpawnFailed when Git itself cannot start', async () => {
    const git = createGitSync({
      adapters: createNodeAdapters(),
      gitBinary: join(base, 'no-such-git'),
      skipVersionCheck: true,
    });

    await expect(git.open(base)).rejects.toMatchObject({ kind: 'SpawnFailed' });
  });

  it('ignores error codes that only appear in the program path', async () => {
    // `spawn <program> ENOENT` names the program, here inside a directory called ENOTDIR.
    const git = createGitSync({
      adapters: createNodeAdapters(),
      gitBinary: join(base, 'ENOTDIR', 'no-such-git'),
      skipVersionCheck: true,
    });

    await expect(git.open(base)).rejects.toMatchObject({ kind: 'SpawnFailed' });
  });

  it('keeps the error code when the program is named like one', async () => {
    // Node reports `spawn ENOENT ENOENT`: only the program's mention is ignored.
    const git = createGitSync({
      adapters: createNodeAdapters(),
      gitBinary: 'ENOENT',
      skipVersionCheck: true,
    });
    const missing = join(base, 'missing');

    await expect(git.open(missing)).rejects.toMatchObject({
      kind: 'NonZeroExit',
      message: `Not a git repository: ${missing} (cannot change to '${missing}': No such file or directory)`,
    });
    await expect(git.open(base)).rejects.toMatchObject({ kind: 'SpawnFailed' });
  });

  it.skipIf(process.platform === 'win32')(
    'keeps SpawnFailed when the program path, not the repository, has a file along it',
    async () => {
      const file = join(base, 'file.txt');
      await writeFile(file, 'not a directory\n');
      const git = createGitSync({
        adapters: createNodeAdapters(),
        gitBinary: join(file, 'git'),
        skipVersionCheck: true,
      });

      await expect(git.open(base)).rejects.toMatchObject({ kind: 'SpawnFailed' });
    },
  );

  it('keeps SpawnFailed for a start failure other than a missing or non-directory path', async () => {
    const node = createNodeAdapters();
    const git = createGitSync({
      adapters: {
        fs: node.fs,
        exec: {
          getCapabilities: () => node.exec.getCapabilities(),
          spawn: () => Promise.reject(new Error('spawn git EACCES')),
        },
      },
    });

    // A path below an unsearchable directory also reads as missing to fs.exists().
    await expect(git.open(join(base, 'missing'))).rejects.toMatchObject({
      kind: 'SpawnFailed',
      message: 'spawn git EACCES',
    });
  });
});
