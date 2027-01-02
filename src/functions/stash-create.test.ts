/**
 * Real-Git tests for stashCreate, stashStore and stashBranch.
 */

import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { openRepo } from './git/open.js';
import { raw } from './repository.js';
import { stashBranch, stashCreate, stashList, stashStore } from './stash.js';

describe('stashCreate, stashStore and stashBranch', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let refusesPlainCommits: boolean;
  // Git 2.98 refreshes the index in `stash create` and answers nothing to stash (exit 0) where
  // earlier Git exits 1 without a message for files whose timestamps alone changed.
  let exitsOneOnTimestamps: boolean;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-stash-create-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'f'), 'one\n');
    await run(['add', 'f']);
    await run(['commit', '-m', 'first']);
    const [major = 0, minor = 0] = (await run(['version'])).match(/\d+/g)?.map(Number) ?? [];
    refusesPlainCommits = major > 2 || (major === 2 && minor >= 43);
    exitsOneOnTimestamps = major < 2 || (major === 2 && minor < 98);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('returns undefined when there is nothing to stash', async () => {
    expect(await stashCreate(repo)).toBeUndefined();
    await writeFile(join(repo.workdir, 'untracked'), 'u\n');
    try {
      expect(await stashCreate(repo)).toBeUndefined();
    } finally {
      await rm(join(repo.workdir, 'untracked'));
    }
  });

  it('passes on the silent exit 1 Git gives when only timestamps changed', async () => {
    await utimes(join(repo.workdir, 'f'), new Date(2000, 0, 1), new Date(2000, 0, 1));
    if (!exitsOneOnTimestamps) {
      expect(await stashCreate(repo)).toBeUndefined();
      return;
    }
    const error = await stashCreate(repo).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GitError);
    expect(error).toMatchObject({ kind: 'NonZeroExit', context: { exitCode: 1 } });
    expect((error as GitError).message).toContain('without a message');
    // Trace lines on stderr: still Git's exit 1.
    await utimes(join(repo.workdir, 'f'), new Date(2001, 0, 1), new Date(2001, 0, 1));
    const traced = (await openRepo(
      { ...git, env: { ...git.env, GIT_TRACE: '1' } },
      repo.workdir,
    )) as WorktreeRepo;
    await expect(stashCreate(traced)).rejects.toMatchObject({ context: { exitCode: 1 } });
    // Once the index is refreshed, Git answers that there is nothing to stash.
    await run(['status', '--porcelain']);
    expect(await stashCreate(repo)).toBeUndefined();
  });

  it('throws instead of reporting nothing to stash when the index is locked', async () => {
    await writeFile(join(repo.workdir, 'f'), 'changed\n');
    const lock = join(repo.workdir, '.git', 'index.lock');
    await writeFile(lock, '');
    try {
      await expect(stashCreate(repo)).rejects.toBeInstanceOf(GitError);
    } finally {
      await rm(lock);
      await raw(repo, ['checkout', '--', 'f']);
    }
  });

  it('throws when the index is locked and only the index differs from HEAD', async () => {
    await writeFile(join(repo.workdir, 'f'), 'staged\n');
    await run(['add', 'f']);
    await writeFile(join(repo.workdir, 'f'), 'one\n');
    const lock = join(repo.workdir, '.git', 'index.lock');
    await writeFile(lock, '');
    try {
      await expect(stashCreate(repo)).rejects.toBeInstanceOf(GitError);
    } finally {
      await rm(lock);
      await run(['reset', '-q', '--', 'f']);
    }
  });

  it('ignores a dirty submodule, as Git does', async () => {
    const sub = (await initRepo(git, join(tempDir, 'sub'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await writeFile(join(sub.workdir, 's'), 's\n');
    await raw(sub, ['add', 's']);
    await raw(sub, ['commit', '-m', 's']);
    const sup = (await initRepo(git, join(tempDir, 'sup'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    const add = await raw(sup, [
      '-c',
      'protocol.file.allow=always',
      'submodule',
      'add',
      sub.workdir,
      'm',
    ]);
    expect(add.exitCode).toBe(0);
    await writeFile(join(sup.workdir, 'g'), 'g\n');
    await raw(sup, ['add', 'g']);
    await raw(sup, ['commit', '-m', 'sup']);
    await writeFile(join(sup.workdir, 'm', 's'), 'dirty\n');
    expect(await stashCreate(sup)).toBeUndefined();
  });

  it('throws when Git fails, such as on an unborn branch', async () => {
    const empty = (await initRepo(git, join(tempDir, 'empty'))) as WorktreeRepo;
    await writeFile(join(empty.workdir, 'f'), 'x\n');
    await raw(empty, ['add', 'f']);
    await expect(stashCreate(empty)).rejects.toBeInstanceOf(GitError);
  });

  it('creates a stash commit without touching the tree, then stores it', async () => {
    await writeFile(join(repo.workdir, 'f'), 'two\n');
    const commit = await stashCreate(repo, { message: '-dashed message' });
    expect(commit).toMatch(/^[0-9a-f]{40}$/);
    expect(await readFile(join(repo.workdir, 'f'), 'utf8')).toBe('two\n');
    expect(await stashList(repo)).toEqual([]);
    expect(await run(['log', '-1', '--format=%s', commit as string])).toBe(
      'On main: -dashed message',
    );
    await stashStore(repo, commit as string, { message: 'stored entry' });
    const [entry] = await stashList(repo);
    expect(entry).toMatchObject({ index: 0, commit });
    expect(entry?.message).toContain('stored entry');
    await writeFile(join(repo.workdir, 'f'), 'three\n');
    const second = await stashCreate(repo);
    await stashStore(repo, second as string);
    const entries = await stashList(repo);
    expect(entries.map((e) => e.commit)).toEqual([second, commit]);
    await stashStore(repo, commit as string, { message: '' });
    expect(await stashList(repo)).toHaveLength(3);
    await run(['stash', 'clear']);
    await run(['checkout', '--', 'f']);
  });

  it('passes an empty message to Git, which uses its default message', async () => {
    await writeFile(join(repo.workdir, 'f'), 'two\n');
    const empty = await stashCreate(repo, { message: '' });
    const none = await stashCreate(repo);
    const subject = (commit: string | undefined) =>
      run(['log', '-1', '--format=%s', commit as string]);
    expect(await subject(empty)).toMatch(/^WIP on main: /);
    expect(await subject(empty)).toBe(await subject(none));
    await run(['checkout', '--', 'f']);
  });

  it('refuses a commit that is not a stash commit', async () => {
    // Git before 2.43 stores any commit.
    if (!refusesPlainCommits) {
      return;
    }
    await expect(stashStore(repo, 'HEAD')).rejects.toBeInstanceOf(GitError);
  });

  it('turns a stash entry into a branch', async () => {
    await writeFile(join(repo.workdir, 'f'), 'older\n');
    await run(['stash', 'push', '-m', 'older']);
    await writeFile(join(repo.workdir, 'f'), 'newer\n');
    await run(['stash', 'push', '-m', 'newer']);
    await stashBranch(repo, 'from-stash', { index: 1 });
    expect(await run(['symbolic-ref', '--short', 'HEAD'])).toBe('from-stash');
    expect(await readFile(join(repo.workdir, 'f'), 'utf8')).toBe('older\n');
    const left = await stashList(repo);
    expect(left).toHaveLength(1);
    expect(left[0]?.message).toContain('newer');
    await run(['checkout', '--', 'f']);
    await run(['switch', 'main']);
    await stashBranch(repo, 'from-latest');
    expect(await readFile(join(repo.workdir, 'f'), 'utf8')).toBe('newer\n');
    expect(await stashList(repo)).toEqual([]);
    await run(['checkout', '--', 'f']);
    await run(['switch', 'main']);
  });

  it('fails for an existing branch or a missing entry', async () => {
    await expect(stashBranch(repo, 'main')).rejects.toBeInstanceOf(GitError);
    await expect(stashBranch(repo, 'other', { index: 3 })).rejects.toBeInstanceOf(GitError);
  });

  it('refuses arguments before Git runs', async () => {
    // @ts-expect-error -- the literal branch name is refused in the types too.
    await expect(stashBranch(repo, '-x')).rejects.toBeInstanceOf(GitArgumentError);
    await expect(stashBranch(repo, 'ok', { index: -1 })).rejects.toBeInstanceOf(GitArgumentError);
    await expect(stashStore(repo, '-x')).rejects.toBeInstanceOf(GitArgumentError);
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    await expect(stashStore(repo, '')).rejects.toBeInstanceOf(GitArgumentError);
  });
});
