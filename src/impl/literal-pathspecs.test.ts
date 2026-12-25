/**
 * `literalPathspecs: true` makes Git read path arguments literally.
 */

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import { GitArgumentError } from '../core/types.js';

function gitIn(dir: string, args: string[]): void {
  execFileSync('git', ['-C', dir, ...args]);
}

function staged(work: string): string[] {
  return execFileSync('git', ['-C', work, 'diff', '--cached', '--name-only', '-z'], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter((name) => name !== '')
    .sort();
}

describe('openRepo with literalPathspecs', () => {
  const git = { runtime: createNodeAdapters() };
  let tempDir: string;
  let work: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-literal-'));
    work = join(tempDir, 'work');
    execFileSync('git', ['init', '-q', work]);
    await writeFile(join(work, 'a.txt'), 'a');
    await writeFile(join(work, 'b.txt'), 'b');
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('reads wildcards as pathspecs by default', async () => {
    const repo = await tg.openRepo(git, work);
    await tg.add(repo, ['*.txt']);
    expect(staged(work)).toEqual(['a.txt', 'b.txt']);
  });

  it('reads a wildcard and pathspec magic literally', async () => {
    // Win32 does not allow `*` or `:` in a file name.
    if (process.platform !== 'win32') {
      await writeFile(join(work, '*.txt'), 'star');
      await writeFile(join(work, ':(exclude)a.txt'), 'magic');
    }
    const repo = await tg.openRepo(git, work, { literalPathspecs: true });
    if (process.platform !== 'win32') {
      await tg.add(repo, ['*.txt', ':(exclude)a.txt']);
      expect(staged(work)).toEqual([':(exclude)a.txt', '*.txt'].sort());
    }
    await expect(tg.add(repo, ['*.md'])).rejects.toThrow(/did not match/);
  });

  it('overrides the other global pathspec settings, which Git refuses alongside it', async () => {
    const repo = await tg.openRepo(git, work, {
      literalPathspecs: true,
      env: { GIT_GLOB_PATHSPECS: '1', GIT_ICASE_PATHSPECS: '1' },
    });
    await tg.add(repo, ['a.txt']);
    expect(staged(work)).toEqual(['a.txt']);
  });

  it('runs checkIgnore, which Git refuses under the setting', async () => {
    await writeFile(join(work, '.gitignore'), '*.log\n');
    const repo = await tg.openRepo(git, work, { literalPathspecs: true });
    expect(await tg.checkIgnore(repo, ['a.log', 'a.txt'])).toEqual(['a.log']);
  });

  it('stashes the named path of a handle opened on a subdirectory', async () => {
    await mkdir(join(work, 'sub'));
    await writeFile(join(work, 'sub', 'a.txt'), 'sub');
    gitIn(work, ['add', '.']);
    gitIn(work, ['-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '-q', '-m', 'i']);
    await writeFile(join(work, 'a.txt'), 'changed');
    await writeFile(join(work, 'sub', 'a.txt'), 'changed');
    const repo = await tg.openRepo(git, join(work, 'sub'), { literalPathspecs: true });
    await tg.stashPush(repo, { paths: ['a.txt'] });
    const changed = execFileSync('git', ['-C', work, 'diff', '--name-only'], { encoding: 'utf8' });
    expect(changed.trim()).toBe('a.txt');
    const stashed = execFileSync('git', ['-C', work, 'stash', 'show', '--name-only'], {
      encoding: 'utf8',
    });
    expect(stashed.trim()).toBe('sub/a.txt');
  });

  it('stashes untracked files and keeps the index', async () => {
    gitIn(work, ['add', '.']);
    gitIn(work, ['-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '-q', '-m', 'i']);
    await writeFile(join(work, 'new.txt'), 'new');
    const repo = await tg.openRepo(git, work, { literalPathspecs: true });
    await tg.stashPush(repo, { includeUntracked: true });
    expect(execFileSync('git', ['-C', work, 'status', '--porcelain'], { encoding: 'utf8' })).toBe(
      '',
    );
    await tg.stashPop(repo);
    await writeFile(join(work, 'a.txt'), 'staged');
    gitIn(work, ['add', 'a.txt']);
    await tg.stashPush(repo, { keepIndex: true });
    expect(staged(work)).toEqual(['a.txt']);
  });

  it('keeps the setting on a worktree added from the handle', async () => {
    gitIn(work, ['add', '.']);
    gitIn(work, ['-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '-q', '-m', 'i']);
    const repo = await tg.openRepo(git, work, { literalPathspecs: true });
    const path = join(tempDir, 'wt');
    const wt = await tg.worktreeAdd(repo, path, { branch: 'wt' });
    await writeFile(join(path, 'new.txt'), 'new');
    await tg.stashPush(wt, { includeUntracked: true });
    expect(execFileSync('git', ['-C', path, 'status', '--porcelain'], { encoding: 'utf8' })).toBe(
      '',
    );
    await expect(tg.stashPush(wt, { pathspecFromFile: 'list' })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('keeps the setting on a worktree added from a bare handle', async () => {
    gitIn(work, ['add', '.']);
    gitIn(work, ['-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '-q', '-m', 'i']);
    const bare = join(tempDir, 'bare.git');
    execFileSync('git', ['clone', '-q', '--bare', work, bare]);
    const repo = await tg.openBareRepo(git, bare, { literalPathspecs: true });
    const path = join(tempDir, 'wt');
    // @ts-expect-error -- worktreeAdd's type takes a worktree handle; at run time it also
    // accepts a bare one, as `git worktree add` does.
    const wt = await tg.worktreeAdd(repo, path, { branch: 'wt' });
    await expect(tg.stashPush(wt, { pathspecFromFile: 'list' })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('refuses pathspecFromFile for stashPush', async () => {
    const repo = await tg.openRepo(git, work, { literalPathspecs: true });
    await expect(tg.stashPush(repo, { pathspecFromFile: 'list' })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('checks out LFS files', async () => {
    const remote = join(tempDir, 'remote');
    execFileSync('git', ['init', '-q', remote]);
    gitIn(remote, ['lfs', 'install', '--local']);
    gitIn(remote, ['lfs', 'track', '*.bin']);
    await writeFile(join(remote, 'a.bin'), 'x'.repeat(2000));
    gitIn(remote, ['add', '.']);
    gitIn(remote, [
      '-c',
      'user.name=a',
      '-c',
      'user.email=a@example.com',
      'commit',
      '-q',
      '-m',
      'i',
    ]);
    const clone = join(tempDir, 'clone');
    execFileSync('git', ['clone', '-q', remote, clone], {
      env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' },
    });
    gitIn(clone, ['lfs', 'install', '--local']);
    const repo = await tg.openRepo(git, clone, { literalPathspecs: true });
    await tg.lfsPull(repo);
    expect((await readFile(join(clone, 'a.bin'), 'utf8')).length).toBe(2000);
  });

  it('refuses a value that is not a boolean', async () => {
    await expect(
      tg.openRepo(git, work, { literalPathspecs: 'yes' as unknown as boolean }),
    ).rejects.toThrow(new GitArgumentError('openRepo: literalPathspecs must be a boolean'));
  });
});
