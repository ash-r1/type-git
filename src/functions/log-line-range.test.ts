/**
 * logLineRange (`git log -L`) against real Git: line numbers, regular expressions, function
 * names, several ranges, a rename, a revision range, and the ranges and files Git refuses.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { logLineRange } from './log.js';

const onWindows: boolean = process.platform === 'win32';
let tempDir: string;
let repo: WorktreeRepo;

const subjects = async (...args: Parameters<typeof logLineRange>): Promise<string[]> =>
  (await logLineRange(...args)).map((commit) => commit.subject);

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'type-git-log-line-range-'));
  const env = { GIT_CONFIG_GLOBAL: join(tempDir, 'global'), GIT_CONFIG_NOSYSTEM: '1' };
  await writeFile(env.GIT_CONFIG_GLOBAL, '');
  repo = await initRepo(createContext({ env }), join(tempDir, 'repo'), { initialBranch: 'main' });
  await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
  await tg.raw(repo, ['config', 'user.name', 'Test User']);
  // `diff=cpp` gives Git a funcname pattern for `:name:` ranges.
  await writeFile(join(repo.workdir, '.gitattributes'), '*.c diff=cpp\n');
  await writeFile(
    join(repo.workdir, 'a.c'),
    'int main() {\n  return 0;\n}\n\nint other() {\n  return 1;\n}\n',
  );
  await tg.add(repo, ['.gitattributes', 'a.c']);
  await tg.commit(repo, { message: 'first' });
  await tg.raw(repo, ['mv', 'a.c', 'b.c']);
  await tg.commit(repo, { message: 'rename' });
  await writeFile(
    join(repo.workdir, 'b.c'),
    'int main() {\n  return 2;\n}\n\nint other() {\n  return 1;\n}\n',
  );
  await tg.add(repo, 'b.c');
  await tg.commit(repo, { message: 'edit main' });
  await tg.raw(repo, ['tag', 'edited']);
  // Windows refuses a colon in a file name, so the path with a colon exists only elsewhere.
  if (!onWindows) {
    await writeFile(join(repo.workdir, 'c:d'), 'x\n');
    await tg.add(repo, 'c:d');
    await tg.commit(repo, { message: 'colon' });
  }
});

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe('logLineRange', () => {
  it('lists the commits that changed a line range, across the rename', async () => {
    expect(await subjects(repo, '1,3:b.c')).toEqual(['edit main', 'first']);
    const [latest] = await logLineRange(repo, '1,3:b.c');
    expect(latest?.hash).toMatch(/^[0-9a-f]{40}$/);
    expect(latest?.parents).toHaveLength(1);
  });

  it('reads regular expressions, relative ends and function names', async () => {
    expect(await subjects(repo, '/return 2/,+1:b.c')).toEqual(['edit main', 'first']);
    expect(await subjects(repo, '^/int other/,+2:b.c')).toEqual(['first']);
    expect(await subjects(repo, ':main:b.c')).toEqual(['edit main', 'first']);
    expect(await subjects(repo, ':other:b.c')).toEqual(['first']);
  });

  it('takes several ranges', async () => {
    expect(await subjects(repo, ['5,7:b.c', '1,1:b.c'])).toEqual(['first']);
  });

  it.skipIf(onWindows)('takes a path with a colon', async () => {
    expect(await subjects(repo, '1,1:c:d')).toEqual(['colon']);
  });

  it('starts from ref and passes the log options', async () => {
    expect(await subjects(repo, '1,3:a.c', { ref: 'edited~2' })).toEqual(['first']);
    expect(await subjects(repo, '1,3:b.c', { ref: 'edited~1..edited' })).toEqual(['edit main']);
    expect(await subjects(repo, '1,3:b.c', { reverse: true })).toEqual(['first', 'edit main']);
    expect(await subjects(repo, '1,3:b.c', { maxCount: 1 })).toEqual(['edit main']);
    const [decorated] = await logLineRange(repo, '1,3:b.c', { decorate: true });
    expect(decorated?.decorations).toContainEqual({ kind: 'ref', ref: 'refs/tags/edited' });
  });

  it('leaves the file, regular expressions and line counts to Git', async () => {
    // The file is looked up in the commit the walk starts from, not under its later name.
    await expect(logLineRange(repo, '1,3:a.c')).rejects.toBeInstanceOf(GitError);
    await expect(logLineRange(repo, '10,20:b.c')).rejects.toThrow(/has only 7 lines/);
    await expect(logLineRange(repo, ':missing:b.c')).rejects.toThrow(/no match/);
    // A range that ends past the file ends at its last line.
    expect(await subjects(repo, '1,20:b.c')).toEqual(['edit main', 'first']);
  });

  it('refuses ranges Git refuses before reading the repository', async () => {
    // @ts-expect-error -- no file name
    await expect(logLineRange(repo, '1,3')).rejects.toBeInstanceOf(GitArgumentError);
    // @ts-expect-error -- line numbers start at 1
    await expect(logLineRange(repo, '0,3:b.c')).rejects.toBeInstanceOf(GitArgumentError);
    // @ts-expect-error -- an empty file name
    await expect(logLineRange(repo, ['1,3:b.c', '1,3:'])).rejects.toBeInstanceOf(GitArgumentError);
    // @ts-expect-error -- no range at all
    await expect(logLineRange(repo, [])).rejects.toBeInstanceOf(GitArgumentError);
    const none: string[] = [];
    await expect(logLineRange(repo, none)).rejects.toBeInstanceOf(GitArgumentError);
    const dynamic: string = '1,+0:b.c';
    await expect(logLineRange(repo, dynamic)).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('refuses the log options Git refuses next to -L', async () => {
    const paths = { paths: ['b.c'] } as never;
    await expect(logLineRange(repo, '1,3:b.c', paths)).rejects.toThrow(/paths is not accepted/);
    // --follow needs exactly one pathspec, which -L never gives.
    const follow = { follow: true } as never;
    await expect(logLineRange(repo, '1,3:b.c', follow)).rejects.toThrow(/follow is not accepted/);
    // @ts-expect-error -- LogLineRangeOpts leaves out follow
    await expect(logLineRange(repo, '1,3:b.c', { follow: true })).rejects.toThrow();
    const inactive = { follow: false, paths: [] } as never;
    expect(await subjects(repo, '1,3:b.c', inactive)).toEqual(['edit main', 'first']);
  });

  it('passes the ref selectors, and leaves one starting commit or several to Git', async () => {
    // One starting commit: the tag, or the one branch.
    for (const opts of [{ tags: true }, { glob: 'refs/tags/*' }, { branches: 'mai*' }] as const) {
      expect(await subjects(repo, '1,3:b.c', opts)).toContain('edit main');
    }
    // Two starting commits: Git names them, and the GitError carries its reason.
    await expect(logLineRange(repo, '1,3:b.c', { tags: true, ref: 'edited~1' })).rejects.toThrow(
      /More than one commit to dig from/,
    );
    // With a selector, exclude takes effect: leaving the tag out leaves one starting commit.
    const excluded = await subjects(repo, '1,3:b.c', {
      tags: true,
      exclude: 'edited',
      ref: 'edited~1',
    });
    expect(excluded).not.toContain('edit main');
    expect(excluded).toContain('first');
    // Git counts the starting points it is given, not the commits: --all gives HEAD and the branch
    // it is on, and a tag given twice is two.
    await expect(logLineRange(repo, '1,3:b.c', { all: true })).rejects.toThrow(
      /More than one commit to dig from/,
    );
    await expect(logLineRange(repo, '1,3:b.c', { tags: true, ref: 'edited' })).rejects.toThrow(
      /More than one commit to dig from/,
    );
    // A selector that matches nothing leaves no starting point: Git does not fall back to HEAD.
    for (const opts of [{ remotes: true }, { glob: 'refs/nothing/*' }] as const) {
      await expect(logLineRange(repo, '1,3:b.c', opts)).rejects.toThrow(/No commit specified/);
    }
  });

  it('passes exclude, which Git ignores without a ref selector', async () => {
    expect(await subjects(repo, '1,3:b.c', { exclude: 'refs/tags/*' })).toEqual([
      'edit main',
      'first',
    ]);
    expect(await subjects(repo, '1,3:b.c', { exclude: ['x', 'y'], ref: 'HEAD' })).toEqual([
      'edit main',
      'first',
    ]);
  });

  it('passes the commit filters of log(), which Git applies next to -L', async () => {
    expect(await subjects(repo, '1,3:b.c', { grep: 'edit', diffFilter: 'M' })).toEqual([
      'edit main',
    ]);
    // Git 2.55 and later apply diffFilter (and pickaxe) to -L output; older Git ignores them there.
    expect(await subjects(repo, '1,3:b.c', { grep: 'edit', diffFilter: 'D' })).toEqual(
      gitAtLeast(2, 55) ? [] : ['edit main'],
    );
  });

  it('keeps ancestryPath, which narrows a revision range', async () => {
    expect(
      await subjects(repo, '1,3:b.c', { ref: 'edited~2..edited', ancestryPath: true }),
    ).toEqual(['edit main']);
  });

  it('follows renames when diff.renames is false', async () => {
    await tg.raw(repo, ['config', 'diff.renames', 'false']);
    try {
      expect(await subjects(repo, '1,3:b.c')).toEqual(['edit main', 'first']);
    } finally {
      await tg.raw(repo, ['config', '--unset', 'diff.renames']);
    }
  });

  it('reads ref as a revision even when a file has its name', async () => {
    await expect(logLineRange(repo, '1,3:b.c', { ref: 'b.c' })).rejects.toThrow(/bad revision/);
    await tg.branchCreate(repo, 'b.c');
    expect(await subjects(repo, '1,3:b.c', { ref: 'b.c' })).toEqual(['edit main', 'first']);
  });
});
