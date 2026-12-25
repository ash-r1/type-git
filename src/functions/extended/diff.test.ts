/**
 * Real-Git tests for diffExtended: files with status and line counts, and the patch on request.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../../adapters/node/index.js';
import type { GitContext } from '../../core/context.js';
import type { WorktreeRepo } from '../../core/repo.js';
import { GitArgumentError } from '../../core/types.js';
import { diff } from '../diff.js';
import { init } from '../git/init.js';
import { raw } from '../repository.js';
import { diffExtended } from './diff.js';

// Windows file names cannot hold a tab; elsewhere the rename target has one, which -z keeps.
const renamed = process.platform === 'win32' ? 'new name.txt' : 'new\tname.txt';

describe('diffExtended', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-diff-extended-'));
    git = {
      runtime: createNodeAdapters(),
      home: tempDir,
      env: {
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'A',
        GIT_AUTHOR_EMAIL: 'a@example.com',
        GIT_COMMITTER_NAME: 'A',
        GIT_COMMITTER_EMAIL: 'a@example.com',
      },
    };
    repo = (await init(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'a.txt'), 'one\ntwo\nthree\n');
    await writeFile(join(repo.workdir, 'old name.txt'), 'line 1\nline 2\nline 3\nline 4\n');
    await run(['add', '.']);
    await run(['commit', '-m', 'first']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('gives each changed path its status and line counts, renames and binaries included', async () => {
    await writeFile(join(repo.workdir, 'a.txt'), 'one\n2\nthree\nfour\n');
    await run(['mv', 'old name.txt', renamed]);
    await writeFile(join(repo.workdir, 'bin.dat'), Buffer.from([0, 1, 2, 0, 3]));
    await run(['add', '.']);
    const { files, patch } = await diffExtended(repo, undefined, {
      staged: true,
      detectRenames: true,
    });
    expect(patch).toBeUndefined();
    expect(files).toEqual(
      expect.arrayContaining([
        { path: 'a.txt', status: 'M', additions: 2, deletions: 1 },
        { path: 'bin.dat', status: 'A', binary: true },
        {
          path: renamed,
          oldPath: 'old name.txt',
          status: 'R',
          similarity: 100,
          additions: 0,
          deletions: 0,
        },
      ]),
    );
    expect(files).toHaveLength(3);
  });

  it('adds the patch with withPatch', async () => {
    await writeFile(join(repo.workdir, 'a.txt'), 'one\n2\nthree\nfour\n');
    await run(['add', 'a.txt']);
    const { files, patch } = await diffExtended(repo, undefined, {
      staged: true,
      paths: ['a.txt'],
      withPatch: true,
    });
    expect(files).toEqual([{ path: 'a.txt', status: 'M', additions: 2, deletions: 1 }]);
    expect(patch).toContain('+four');
  });

  it('refuses a combined diff of a merge commit against all its parents', async () => {
    const merged = (await init(git, join(tempDir, 'combined'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    const runIn = async (argv: string[]): Promise<void> => {
      const result = await raw(merged, argv);
      if (result.exitCode !== 0 && argv[0] !== 'merge') {
        throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
      }
    };
    await writeFile(join(merged.workdir, 'f'), 'a\n');
    await runIn(['add', 'f']);
    await runIn(['commit', '-q', '-m', 'a']);
    await runIn(['checkout', '-q', '-b', 'topic']);
    await writeFile(join(merged.workdir, 'f'), 'b\n');
    await runIn(['commit', '-q', '-am', 'topic']);
    await runIn(['checkout', '-q', 'main']);
    await writeFile(join(merged.workdir, 'f'), 'c\n');
    await runIn(['commit', '-q', '-am', 'main']);
    await runIn(['merge', '-q', 'topic']);
    await writeFile(join(merged.workdir, 'f'), 'resolved\n');
    await runIn(['add', 'f']);
    await runIn(['commit', '-q', '-m', 'merge']);
    // Since Git 2.27 `git diff --name-status HEAD^!` prints `MM`, one letter per parent (older
    // Git compares against the first parent only).
    const printed = await raw(merged, ['diff', '--name-status', 'HEAD^!']);
    if (printed.stdout.startsWith('MM')) {
      await expect(diffExtended(merged, 'HEAD^!')).rejects.toMatchObject({
        kind: 'ParseError',
        message: expect.stringContaining('combined diff'),
      });
    }
    expect((await diffExtended(merged, 'HEAD^1')).files).toEqual([
      { path: 'f', status: 'M', additions: 1, deletions: 1 },
    ]);

    // A merge whose parents changed different files: the combined --name-status lists nothing,
    // while --numstat still counts the paths against the first parent.
    await runIn(['checkout', '-q', '-b', 'side']);
    await writeFile(join(merged.workdir, 'side.txt'), 'side\n');
    await runIn(['add', 'side.txt']);
    await runIn(['commit', '-q', '-m', 'side']);
    await runIn(['checkout', '-q', 'main']);
    await writeFile(join(merged.workdir, 'main.txt'), 'main\n');
    await runIn(['add', 'main.txt']);
    await runIn(['commit', '-q', '-m', 'main 2']);
    await runIn(['merge', '-q', '--no-ff', '-m', 'merge side', 'side']);
    const named = await raw(merged, ['diff', '--name-status', 'HEAD^!']);
    const counted = await raw(merged, ['diff', '--numstat', 'HEAD^!']);
    if (named.stdout === '' && counted.stdout !== '') {
      expect(await diff(merged, 'HEAD^!', { nameStatus: true })).toEqual({ files: [] });
      await expect(diffExtended(merged, 'HEAD^!')).rejects.toMatchObject({
        kind: 'ParseError',
        message: expect.stringContaining('combined diff'),
      });
    }
  });

  it('returns no files when nothing changed', async () => {
    expect(await diffExtended(repo, 'HEAD', { paths: ['missing'] })).toEqual({ files: [] });
  });

  it('refuses the output options it sets itself', async () => {
    await expect(diffExtended(repo, undefined, { numstat: true } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('pairs the records of an unmerged path by position, and counts an uncounted path as zero', async () => {
    const other = (await init(git, join(tempDir, 'conflict'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    const runIn = async (argv: string[]): Promise<void> => {
      const result = await raw(other, argv);
      if (result.exitCode !== 0 && argv[0] !== 'merge') {
        throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
      }
    };
    await writeFile(join(other.workdir, 'conf.txt'), 'base\n');
    await writeFile(join(other.workdir, 'ws.txt'), 'w\n');
    await runIn(['add', '.']);
    await runIn(['commit', '-q', '-m', 'base']);
    await runIn(['checkout', '-q', '-b', 'topic']);
    await writeFile(join(other.workdir, 'conf.txt'), 'topic\n');
    await runIn(['commit', '-q', '-am', 'topic']);
    await runIn(['checkout', '-q', 'main']);
    await writeFile(join(other.workdir, 'conf.txt'), 'main\n');
    await runIn(['commit', '-q', '-am', 'main']);
    await runIn(['merge', '-q', 'topic']);
    // `git diff` lists conf.txt twice: `U` and its working-tree change, in both lists.
    const named = await raw(other, ['diff', '-z', '--name-status']);
    const counted = await raw(other, ['diff', '-z', '--numstat']);
    const { files } = await diffExtended(other);
    expect(files.map((entry) => entry.status)).toEqual(
      named.stdout.split('\0').filter((_, index) => index % 2 === 0 && _ !== ''),
    );
    const expected = counted.stdout
      .split('\0')
      .filter((record) => record !== '')
      .map((record) => record.split('\t').slice(0, 2).map(Number));
    expect(files.map((entry) => [entry.additions, entry.deletions])).toEqual(expected);

    // A whitespace-only change: Git 2.43 lists it in --name-status -w but not in --numstat -w.
    await runIn(['merge', '--abort']);
    await writeFile(join(other.workdir, 'ws.txt'), 'w  \n');
    const spaced = await diffExtended(other, undefined, { ignoreWhitespace: true });
    for (const entry of spaced.files) {
      expect(entry).toMatchObject({ path: 'ws.txt', additions: 0, deletions: 0 });
    }
  });
});
