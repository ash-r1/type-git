/**
 * Real-Git tests for blame: the parsed porcelain output and the options that change which
 * commits lines are blamed on.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { BlameOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { blame, parseBlamePorcelain } from './blame.js';
import { raw } from './repository.js';

describe('blame', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let first: string;
  let second: string;
  let renamed: string;

  async function run(argv: string[], env?: Record<string, string>): Promise<string> {
    const result = await raw(repo, argv, env ? { env } : undefined);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-blame-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'f'), 'alpha\nbeta\n');
    await run(['add', 'f']);
    await run(['commit', '-m', 'first'], {
      GIT_AUTHOR_NAME: 'Ann Author',
      GIT_AUTHOR_EMAIL: 'ann@example.com',
      GIT_AUTHOR_DATE: '1700000000 +0900',
    });
    first = await run(['rev-parse', 'HEAD']);
    await writeFile(join(repo.workdir, 'f'), 'alpha\nBETA\ngamma  \n');
    await run(['commit', '-am', 'second line changed']);
    second = await run(['rev-parse', 'HEAD']);
    await run(['mv', 'f', 'g']);
    await run(['commit', '-m', 'rename']);
    renamed = await run(['rev-parse', 'HEAD']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('returns each line with its commit, line numbers and path', async () => {
    const result = await blame(repo, 'g');
    expect(
      result.lines.map((l) => [l.commit.hash, l.originalLine, l.finalLine, l.content]),
    ).toEqual([
      [first, 1, 1, 'alpha'],
      [second, 2, 2, 'BETA'],
      [second, 3, 3, 'gamma  '],
    ]);
    // The rename keeps the lines on the commits that wrote them, under the old path.
    expect(result.lines.map((l) => l.path)).toEqual(['f', 'f', 'f']);
    expect(result.commits.map((c) => c.hash)).toEqual([first, second]);
    expect(result.lines[1]?.commit).toBe(result.lines[2]?.commit);
    expect(renamed).not.toBe(second);
  });

  it('reads names and summaries as UTF-8 whatever i18n.logOutputEncoding says', async () => {
    const latin = (await initRepo(git, join(tempDir, 'latin'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await writeFile(join(latin.workdir, 'f'), 'x\n');
    expect((await raw(latin, ['add', 'f'])).exitCode).toBe(0);
    const commit = await raw(latin, ['-c', 'user.name=Jörg Müller', 'commit', '-m', 'Grüße']);
    expect(commit.exitCode).toBe(0);
    expect((await raw(latin, ['config', 'i18n.logOutputEncoding', 'ISO-8859-1'])).exitCode).toBe(0);
    const result = await blame(latin, 'f');
    expect(result.commits[0]?.author.name).toBe('Jörg Müller');
    expect(result.commits[0]?.summary).toBe('Grüße');
  });

  it('parses the commit information', async () => {
    const [ann, other] = (await blame(repo, 'g')).commits;
    expect(ann).toMatchObject({
      hash: first,
      author: { name: 'Ann Author', email: 'ann@example.com', time: 1700000000, timezone: '+0900' },
      committer: { name: 'Test User', email: 'test@example.com' },
      summary: 'first',
      boundary: true,
    });
    expect(other).toMatchObject({ summary: 'second line changed', boundary: false });
  });

  it('gives each line the previous commit and path it was followed into', async () => {
    const { lines } = await blame(repo, 'g');
    expect(lines[0]?.previous).toBeUndefined();
    expect(lines[1]?.previous).toEqual({ hash: first, path: 'f' });
    expect(lines[2]?.previous).toEqual({ hash: first, path: 'f' });
    expect(lines.every((l) => !(l.ignored || l.unblamable))).toBe(true);
  });

  it('blames a revision and line ranges', async () => {
    const old = await blame(repo, 'f', { rev: first });
    expect(old.lines.map((l) => l.content)).toEqual(['alpha', 'beta']);
    const ranged = await blame(repo, 'g', { lines: ['3,3', '1,1'] });
    expect(ranged.lines.map((l) => l.finalLine)).toEqual([1, 3]);
    const regex = await blame(repo, 'g', { lines: '/BETA/,+1' });
    expect(regex.lines.map((l) => l.content)).toEqual(['BETA']);
  });

  it('marks uncommitted lines with an all-zero hash', async () => {
    await writeFile(join(repo.workdir, 'g'), 'alpha\nBETA\ngamma  \nnew\n');
    try {
      const result = await blame(repo, 'g');
      expect(result.lines[3]?.commit.hash).toMatch(/^0+$/);
      expect(result.lines[3]?.path).toBe('g');
    } finally {
      await run(['checkout', '--', 'g']);
    }
  });

  it('passes over ignored revisions', async () => {
    const result = await blame(repo, 'g', { ignoreRev: second });
    expect(result.lines[1]?.commit.hash).toBe(first);
    // Git reports the marks in porcelain output from 2.50.
    const [major = 0, minor = 0] = (await run(['version'])).match(/\d+/g)?.map(Number) ?? [];
    const marks = major > 2 || (major === 2 && minor >= 50);
    expect(result.lines[1]?.ignored).toBe(marks);
    // The added third line has nothing earlier to be blamed on.
    expect(result.lines[2]).toMatchObject({ commit: { hash: second }, unblamable: marks });
    await writeFile(join(tempDir, 'ignore'), `${second}\n`);
    const fromFile = await blame(repo, 'g', { ignoreRevsFile: join(tempDir, 'ignore') });
    expect(fromFile.lines[1]?.commit.hash).toBe(first);
    await run(['config', 'blame.ignoreRevsFile', join(tempDir, 'ignore')]);
    try {
      expect((await blame(repo, 'g')).lines[1]?.commit.hash).toBe(first);
      expect((await blame(repo, 'g', { ignoreRevsFile: false })).lines[1]?.commit.hash).toBe(
        second,
      );
    } finally {
      await run(['config', '--unset', 'blame.ignoreRevsFile']);
    }
  });

  it('treats the root commit as a normal commit with root', async () => {
    const result = await blame(repo, 'g', { root: true });
    expect(result.commits[0]?.boundary).toBe(false);
    await run(['config', 'blame.showRoot', 'true']);
    try {
      expect((await blame(repo, 'g')).commits[0]?.boundary).toBe(false);
      expect((await blame(repo, 'g', { root: false })).commits[0]?.boundary).toBe(true);
    } finally {
      await run(['config', '--unset', 'blame.showRoot']);
    }
  });

  // Windows file names cannot hold '"' or a newline.
  it.skipIf(process.platform === 'win32')('decodes quoted paths', async () => {
    const path = 'q"uote \u00e4\nx';
    await writeFile(join(repo.workdir, path), 'one\n');
    await run(['add', '--', path]);
    await run(['commit', '-m', 'quoted']);
    await run(['mv', '--', path, `${path}2`]);
    await writeFile(join(repo.workdir, `${path}2`), 'one\ntwo\n');
    await run(['commit', '-am', 'renamed quoted']);
    const { lines } = await blame(repo, `${path}2`);
    expect(lines.map((l) => l.path)).toEqual([path, `${path}2`]);
    expect(lines[1]?.previous?.path).toBe(path);
  });

  it('keeps previous apart when one commit is blamed under two paths', async () => {
    await writeFile(
      join(repo.workdir, 'p1'),
      'the first line copied from p1, long enough to be found\n',
    );
    await writeFile(
      join(repo.workdir, 'p2'),
      'the second line copied from p2, long enough to be found\n',
    );
    await run(['add', 'p1', 'p2']);
    await run(['commit', '-m', 'base']);
    const base = await run(['rev-parse', 'HEAD']);
    await writeFile(
      join(repo.workdir, 'p1'),
      'the first line changed in p1, long enough to be copied\n',
    );
    await writeFile(
      join(repo.workdir, 'p2'),
      'the second line changed in p2, long enough to be copied\n',
    );
    await run(['commit', '-am', 'change both']);
    const both = await run(['rev-parse', 'HEAD']);
    await writeFile(
      join(repo.workdir, 'dst'),
      'the first line changed in p1, long enough to be copied\nmiddle\nthe second line changed in p2, long enough to be copied\n',
    );
    await run(['add', 'dst']);
    await run(['commit', '-m', 'copy']);
    const { lines } = await blame(repo, 'dst', { detectCopies: 3 });
    expect(lines[0]).toMatchObject({ commit: { hash: both }, path: 'p1' });
    expect(lines[0]?.previous).toEqual({ hash: base, path: 'p1' });
    expect(lines[2]).toMatchObject({ commit: { hash: both }, path: 'p2' });
    expect(lines[2]?.previous).toEqual({ hash: base, path: 'p2' });
  });

  it('blames given contents in place of the file', async () => {
    await writeFile(join(tempDir, 'contents'), 'alpha\nchanged\n');
    const result = await blame(repo, 'g', { contents: join(tempDir, 'contents') });
    expect(result.lines.map((l) => l.content)).toEqual(['alpha', 'changed']);
    expect(result.lines[1]?.commit.hash).toMatch(/^0+$/);
  });

  it('accepts the copy and move detection options and whitespace', async () => {
    const opts: BlameOpts[] = [
      { detectMoves: true },
      { detectMoves: 20 },
      { detectCopies: true },
      { detectCopies: 3 },
      { ignoreWhitespace: true },
      { firstParent: true },
      { since: '1970-01-02' },
    ];
    for (const o of opts) {
      expect((await blame(repo, 'g', o)).lines).toHaveLength(3);
    }
  });

  it('blames a path that starts with a dash', async () => {
    await writeFile(join(repo.workdir, '-dash'), 'x\n');
    await run(['add', '--', '-dash']);
    await run(['commit', '-m', 'dash']);
    expect((await blame(repo, '-dash')).lines[0]?.content).toBe('x');
  });

  it('returns no lines for an empty file', async () => {
    await writeFile(join(repo.workdir, 'empty'), '');
    await run(['add', 'empty']);
    await run(['commit', '-m', 'empty']);
    expect(await blame(repo, 'empty')).toEqual({ lines: [], commits: [] });
  });

  it('fails for a path Git does not know', async () => {
    await expect(blame(repo, 'missing')).rejects.toBeInstanceOf(GitError);
  });

  it('refuses arguments before Git runs', async () => {
    const refused: [string, BlameOpts][] = [
      ['', {}],
      ['g', { rev: '-x' }],
      ['g', { rev: '' }],
      ['g', { lines: '' }],
      ['g', { ignoreRev: '' }],
      ['g', { detectMoves: -1 }],
      ['g', { detectMoves: 1.5 }],
      ['g', { detectCopies: 4 as 3 }],
      ['g', { contents: '-' }],
    ];
    for (const [path, opts] of refused) {
      await expect(blame(repo, path, opts)).rejects.toBeInstanceOf(GitArgumentError);
    }
  });

  it('reports output it cannot parse', () => {
    expect(() => parseBlamePorcelain('not porcelain\n')).toThrow(GitError);
    expect(() => parseBlamePorcelain(`${'a'.repeat(40)} 1 1 1\n`)).toThrow(GitError);
  });
});
