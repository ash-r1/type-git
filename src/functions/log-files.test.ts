/**
 * `logFiles()` against real Git: each commit with the files it changed, merges, renames, and the
 * log options that limit the files.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withoutRepositoryEnv } from '../../test/support/git-env.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { openRepo } from './git/open.js';
import { log } from './log.js';
import { logFiles } from './log-files.js';

describe('logFiles', () => {
  let root: string;
  let repo: WorktreeRepo;
  const identity = {
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  const sh = (...args: string[]): string =>
    execFileSync('git', ['-C', repo.workdir, ...args], {
      encoding: 'utf8',
      env: {
        ...withoutRepositoryEnv(process.env),
        HOME: join(root, 'home'),
        GIT_CONFIG_NOSYSTEM: '1',
        ...identity,
      },
    }).trim();
  const write = (path: string, content: string) => writeFile(join(repo.workdir, path), content);
  const summary = async (opts: Parameters<typeof logFiles>[1]) =>
    (await logFiles(repo, opts)).map((commit) => [
      commit.subject,
      commit.files.map((file) =>
        file.oldPath
          ? `${file.status} ${file.oldPath} -> ${file.path}`
          : `${file.status} ${file.path}`,
      ),
    ]);

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-log-files-'));
    repo = (await initRepo(
      { runtime: createNodeAdapters(), home: join(root, 'home'), env: identity },
      join(root, 'repo'),
      { initialBranch: 'main' },
    )) as WorktreeRepo;
    await mkdir(join(repo.workdir, 'dir'));
    await write('a.txt', 'one\ntwo\nthree\nfour\nfive\n');
    await write('dir/d.txt', 'd\n');
    sh('add', '.');
    sh('commit', '-q', '-m', 'one');
    sh('checkout', '-q', '-b', 'side');
    await write('s.txt', 's\n');
    sh('add', 's.txt');
    sh('commit', '-q', '-m', 'side');
    sh('checkout', '-q', 'main');
    await write('b.txt', 'needle\n');
    sh('add', 'b.txt');
    sh('commit', '-q', '-m', 'two');
    sh('merge', '-q', '--no-ff', '-m', 'Merge side', 'side');
    sh('commit', '-q', '--allow-empty', '-m', 'empty');
    sh('mv', 'a.txt', 'renamed.txt');
    await write('dir/d.txt', 'changed\n');
    sh('add', '.');
    sh('commit', '-q', '-m', 'mv\n\nbody line');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('returns each commit with the files it changed, a merge with none', async () => {
    expect(await summary({})).toEqual([
      ['mv', ['M dir/d.txt', 'R a.txt -> renamed.txt']],
      ['empty', []],
      ['Merge side', []],
      ['two', ['A b.txt']],
      ['side', ['A s.txt']],
      ['one', ['A a.txt', 'A dir/d.txt']],
    ]);
    const [first] = await logFiles(repo, { maxCount: 1 });
    const [plain] = await log(repo, { maxCount: 1 });
    const { files, ...commit } = first!;
    expect(commit).toEqual(plain);
    expect(files.find((file) => file.status === 'R')).toEqual({
      status: 'R',
      path: 'renamed.txt',
      oldPath: 'a.txt',
      similarity: 100,
    });
  });

  it('gives a merge its difference from the first parent with firstParent', async () => {
    expect(await summary({ firstParent: true })).toEqual([
      ['mv', ['M dir/d.txt', 'R a.txt -> renamed.txt']],
      ['empty', []],
      ['Merge side', ['A s.txt']],
      ['two', ['A b.txt']],
      ['one', ['A a.txt', 'A dir/d.txt']],
    ]);
  });

  it('finds renames as diff() does', async () => {
    expect((await summary({ maxCount: 1, detectRenames: 'no' }))[0]).toEqual([
      'mv',
      ['D a.txt', 'M dir/d.txt', 'A renamed.txt'],
    ]);
    expect((await summary({ maxCount: 1, detectRenames: true }))[0]?.[1]).toContain(
      'R a.txt -> renamed.txt',
    );
    await expect(logFiles(repo, { detectRenames: '' })).rejects.toThrow(GitArgumentError);
  });

  it('reads copies, with the source path, when the configuration detects them', async () => {
    const lines = Array.from({ length: 12 }, (_, i) => `line ${i}`).join('\n');
    sh('checkout', '-q', '-b', 'copies');
    try {
      await write('src.txt', `${lines}\n`);
      sh('add', 'src.txt');
      sh('commit', '-q', '-m', 'src');
      await write('src.txt', `${lines}\nmore\n`);
      await write('copy.txt', `${lines}\n`);
      sh('add', '.');
      sh('commit', '-q', '-m', 'copy');
      sh('config', 'diff.renames', 'copies');
      const [commit] = await logFiles(repo, { ref: 'copies', maxCount: 1 });
      expect(commit?.files).toEqual([
        expect.objectContaining({ status: 'C', oldPath: 'src.txt', path: 'copy.txt' }),
        expect.objectContaining({ status: 'M', path: 'src.txt' }),
      ]);
    } finally {
      sh('config', '--unset', 'diff.renames');
      sh('checkout', '-q', 'main');
    }
  });

  it('reads options inherited from a prototype, as log() does', async () => {
    const opts = Object.create({ maxCount: 1, detectRenames: 'no' }) as Parameters<
      typeof logFiles
    >[1];
    const [commit, ...rest] = await logFiles(repo, opts);
    expect(rest).toEqual([]);
    expect(commit?.files.map((file) => file.status)).toEqual(['D', 'M', 'A']);
  });

  it('limits the files with paths, diffFilter and pickaxe', async () => {
    expect(await summary({ paths: ['dir'] })).toEqual([
      ['mv', ['M dir/d.txt']],
      ['one', ['A dir/d.txt']],
    ]);
    expect(await summary({ diffFilter: 'A', maxCount: 4 })).toEqual([
      ['two', ['A b.txt']],
      ['side', ['A s.txt']],
      ['one', ['A a.txt', 'A dir/d.txt']],
    ]);
    expect(await summary({ pickaxe: 'needle' })).toEqual([['two', ['A b.txt']]]);
    expect(await summary({ paths: ['renamed.txt'], follow: true })).toEqual([
      ['mv', ['R a.txt -> renamed.txt']],
      ['one', ['A a.txt']],
    ]);
  });

  it('lists paths from the top of the working tree from a subdirectory handle', async () => {
    const sub = (await openRepo(
      { runtime: createNodeAdapters(), env: { GIT_CONFIG_PARAMETERS: "'diff.relative=true'" } },
      join(repo.workdir, 'dir'),
    )) as WorktreeRepo;
    const [first] = await logFiles(sub, { maxCount: 1 });
    expect(first?.files.map((file) => file.path)).toEqual(['dir/d.txt', 'renamed.txt']);
  });

  it('lists the files of the root commit whatever log.showRoot says', async () => {
    const noRoot = (await openRepo(
      { runtime: createNodeAdapters(), env: { GIT_CONFIG_PARAMETERS: "'log.showRoot=false'" } },
      repo.workdir,
    )) as WorktreeRepo;
    const commits = await logFiles(noRoot, {});
    expect(commits.at(-1)?.files.map((file) => file.path)).toEqual(['a.txt', 'dir/d.txt']);
  });

  it('keeps decorations and source', async () => {
    const [first] = await logFiles(repo, { maxCount: 1, decorate: true, source: true });
    expect(first?.decorations).toContainEqual({ kind: 'ref', ref: 'refs/heads/main' });
    expect(first?.source).toBe('HEAD');
    expect(first?.files).toHaveLength(2);
  });
});
