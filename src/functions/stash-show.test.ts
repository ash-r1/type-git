/**
 * Real-Git tests for stashShow: the files a stash entry changes, read from `--raw --numstat -z`.
 */

import { chmod, mkdir, mkdtemp, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { StashShowOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { openRepo } from './git/open.js';
import { raw } from './repository.js';
import { parseStashShow, stashShow } from './stash.js';

describe('stashShow', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let untrackedSupported: boolean;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-stash-show-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'a'), '1\n2\n3\n4\n5\n6\n7\n');
    await writeFile(join(repo.workdir, 'bin'), 'x\0y');
    await writeFile(join(repo.workdir, 'keep'), 'k\n');
    await run(['add', '.']);
    await run(['commit', '-m', 'first']);
    // Entry 1: a modified file only.
    await writeFile(join(repo.workdir, 'keep'), 'k\nmore\n');
    await run(['stash', 'push', '-m', 'older']);
    // Entry 0: a rename with an edit, a binary change, a deletion and an untracked file.
    await run(['mv', 'a', 'b']);
    await writeFile(join(repo.workdir, 'b'), '1\n2\n3\n4\n5\n6\n7\n8\n');
    await writeFile(join(repo.workdir, 'bin'), 'x\0yz');
    await unlink(join(repo.workdir, 'keep'));
    await writeFile(join(repo.workdir, 'untracked'), 'u\n');
    await run(['add', '-A', 'b', 'bin', 'keep']);
    await run(['stash', 'push', '--include-untracked', '-m', 'newer']);
    const [major = 0, minor = 0] = (await run(['version'])).match(/\d+/g)?.map(Number) ?? [];
    untrackedSupported = major > 2 || (major === 2 && minor >= 32);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('lists the files of the latest entry', async () => {
    const files = await stashShow(repo);
    expect(files.map(({ oldObject: _o, newObject: _n, ...rest }) => rest)).toEqual([
      {
        path: 'b',
        oldPath: 'a',
        status: 'R',
        similarity: expect.any(Number),
        oldMode: '100644',
        newMode: '100644',
        additions: 1,
        deletions: 0,
        binary: false,
      },
      { path: 'bin', status: 'M', oldMode: '100644', newMode: '100644', binary: true },
      {
        path: 'keep',
        status: 'D',
        oldMode: '100644',
        newMode: '000000',
        additions: 0,
        deletions: 1,
        binary: false,
      },
    ]);
    expect(files[0]?.oldObject).toMatch(/^[0-9a-f]{40}$/);
    expect(files[2]?.newObject).toMatch(/^0{40}$/);
  });

  it('shows an older entry by index', async () => {
    const files = await stashShow(repo, { index: 1 });
    expect(files.map((f) => [f.status, f.path, f.additions, f.deletions])).toEqual([
      ['M', 'keep', 1, 0],
    ]);
  });

  it('turns rename detection off or tunes it', async () => {
    const off = await stashShow(repo, { findRenames: false });
    expect(off.map((f) => [f.status, f.path])).toEqual([
      ['D', 'a'],
      ['A', 'b'],
      ['M', 'bin'],
      ['D', 'keep'],
    ]);
    const strict = await stashShow(repo, { findRenames: 100 });
    expect(strict.some((f) => f.status === 'R')).toBe(false);
    for (const value of ['false', 'copies']) {
      await run(['config', 'diff.renames', value]);
      try {
        expect((await stashShow(repo)).map((f) => f.status)).toEqual(['R', 'M', 'D']);
      } finally {
        await run(['config', '--unset', 'diff.renames']);
      }
    }
  });

  it('shows the untracked files when asked', async () => {
    if (!untrackedSupported) {
      return;
    }
    const all = await stashShow(repo, { includeUntracked: true });
    expect(all.map((f) => f.path)).toEqual(['b', 'bin', 'keep', 'untracked']);
    const only = await stashShow(repo, { onlyUntracked: true });
    expect(only.map((f) => [f.status, f.path, f.oldMode])).toEqual([['A', 'untracked', '000000']]);
  });

  it('ignores stash.showIncludeUntracked and diff.relative', async () => {
    await run(['config', 'stash.showIncludeUntracked', 'true']);
    await run(['config', 'diff.relative', 'true']);
    await mkdir(join(repo.workdir, 'sub'), { recursive: true });
    try {
      // diff.relative only matters below the top of the tree.
      const sub = (await openRepo(git, join(repo.workdir, 'sub'))) as WorktreeRepo;
      expect((await stashShow(sub)).map((f) => f.path)).toEqual(['b', 'bin', 'keep']);
    } finally {
      await run(['config', '--unset', 'stash.showIncludeUntracked']);
      await run(['config', '--unset', 'diff.relative']);
      await rm(join(repo.workdir, 'sub'), { recursive: true, force: true });
    }
  });

  it('lists nothing for an entry with only staged changes, or no untracked files', async () => {
    await writeFile(join(repo.workdir, 'bin'), 'staged');
    await run(['add', 'bin']);
    await writeFile(join(repo.workdir, 'bin'), 'x\0y');
    await run(['stash', 'push', '-m', 'index only']);
    try {
      expect(await stashShow(repo)).toEqual([]);
      if (untrackedSupported) {
        expect(await stashShow(repo, { index: 2, onlyUntracked: true })).toEqual([]);
      }
    } finally {
      await run(['stash', 'drop']);
    }
  });

  // Windows checkouts have no symlinks or executable bits by default.
  it.skipIf(process.platform === 'win32')('reports type and mode changes', async () => {
    await symlink('a', join(repo.workdir, 'keep-link'));
    await run(['add', 'keep-link']);
    await run(['commit', '-m', 'link']);
    try {
      await unlink(join(repo.workdir, 'keep-link'));
      await writeFile(join(repo.workdir, 'keep-link'), 'a');
      await chmod(join(repo.workdir, 'keep'), 0o755);
      await run(['stash', 'push', '-m', 'types']);
      const files = await stashShow(repo);
      expect(files.map((f) => [f.status, f.path, f.oldMode, f.newMode])).toEqual([
        ['M', 'keep', '100644', '100755'],
        ['T', 'keep-link', '120000', '100644'],
      ]);
      expect(files[0]).toMatchObject({ additions: 0, deletions: 0 });
      expect(files[0]?.oldObject).toBe(files[0]?.newObject);
      await run(['stash', 'drop']);
    } finally {
      await run(['reset', '--hard', 'HEAD~1']);
    }
  });

  it('lists submodules whatever the ignore settings say', async () => {
    const sub = (await initRepo(git, join(tempDir, 'sub'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await writeFile(join(sub.workdir, 'f'), 'one\n');
    await raw(sub, ['add', 'f']);
    await raw(sub, ['commit', '-m', 'one']);
    await run(['-c', 'protocol.file.allow=always', 'submodule', 'add', sub.workdir, 'sm']);
    await run(['commit', '-m', 'add sm']);
    try {
      const inner = (await openRepo(git, join(repo.workdir, 'sm'))) as WorktreeRepo;
      await writeFile(join(inner.workdir, 'f'), 'two\n');
      await raw(inner, ['commit', '-am', 'two']);
      // `git stash push` does not save submodule changes, so the entry is built by hand: a
      // worktree commit with the new gitlink whose parents are HEAD and an unchanged index commit.
      await run(['add', 'sm']);
      const tree = await run(['write-tree']);
      const index = await run(['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'index']);
      const work = await run(['commit-tree', tree, '-p', 'HEAD', '-p', index, '-m', 'bump']);
      await run(['stash', 'store', '-m', 'bump', work]);
      await run(['config', 'diff.ignoreSubmodules', 'all']);
      const files = await stashShow(repo);
      expect(files.map((f) => [f.status, f.path, f.newMode])).toEqual([['M', 'sm', '160000']]);
      await run(['stash', 'drop']);
    } finally {
      await run(['config', '--unset', 'diff.ignoreSubmodules']);
      await run(['reset', '--hard', 'HEAD~1']);
      await rm(join(repo.workdir, 'sm'), { recursive: true, force: true });
      await rm(join(repo.workdir, '.git', 'modules'), { recursive: true, force: true });
    }
  });

  it('fails for an entry that does not exist', async () => {
    await expect(stashShow(repo, { index: 5 })).rejects.toBeInstanceOf(GitError);
  });

  it('refuses arguments before Git runs', async () => {
    const refused: StashShowOpts[] = [
      { index: -1 },
      { index: 1.5 },
      // @ts-expect-error -- the types refuse this combination too
      { includeUntracked: true, onlyUntracked: true },
      { findRenames: 101 },
      { findRenames: -1 },
      { findRenames: 0 },
      { findRenames: 0.5 },
    ];
    for (const opts of refused) {
      await expect(stashShow(repo, opts)).rejects.toBeInstanceOf(GitArgumentError);
    }
  });

  it('reports output it cannot parse', () => {
    expect(parseStashShow('')).toEqual([]);
    expect(() => parseStashShow(':bad\0x\0')).toThrow(GitError);
    const record = `:100644 100644 ${'a'.repeat(40)} ${'b'.repeat(40)} M\0x\0`;
    expect(() => parseStashShow(record)).toThrow(GitError);
    expect(() => parseStashShow(`${record}1\t0\ty\0`)).toThrow(GitError);
    expect(() => parseStashShow(`${record}1\t0\tx\0extra\0`)).toThrow(GitError);
    expect(parseStashShow(`${record}1\t0\tx\0`)).toHaveLength(1);
    const rename = `:100644 100644 ${'a'.repeat(40)} ${'b'.repeat(40)} R90\0old\0new\0`;
    expect(parseStashShow(`${rename}1\t0\t\0old\0new\0`)[0]).toMatchObject({
      oldPath: 'old',
      path: 'new',
      similarity: 90,
    });
    expect(() => parseStashShow(`${rename}1\t0\t\0other\0new\0`)).toThrow(GitError);
    expect(() => parseStashShow(`${rename}1\t0\t\0old\0other\0`)).toThrow(GitError);
  });
});
