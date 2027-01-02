/**
 * Real-Git tests for grep and grepFiles: the parsed `--null` output and the options that choose
 * what is searched.
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { GrepLinesOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { grep, grepFiles, parseGrepOutput } from './grep.js';
import { raw } from './repository.js';

describe('grep', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let version: [number, number];

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-grep-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'a'), 'foo bar\nbaz Foo\nnothing\n');
    await writeFile(join(repo.workdir, 'bin'), 'x\0foo\n');
    await mkdir(join(repo.workdir, 'd', 'e'), { recursive: true });
    await writeFile(join(repo.workdir, 'd', 'c'), 'nofoo\n');
    await writeFile(join(repo.workdir, 'd', 'e', 'deep'), 'foo deep\n');
    await writeFile(join(repo.workdir, '-dash'), 'foo dash\n');
    await run(['add', '--', '.']);
    await run(['commit', '-m', 'first']);
    const [major = 0, minor = 0] = (await run(['version'])).match(/\d+/g)?.map(Number) ?? [];
    version = [major, minor];
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('returns matching lines with line, column and text', async () => {
    const { matches, binaryMatches } = await grep(repo, 'foo');
    expect(matches).toEqual([
      { path: '-dash', line: 1, column: 1, content: 'foo dash' },
      { path: 'a', line: 1, column: 1, content: 'foo bar' },
      { path: 'd/c', line: 1, column: 3, content: 'nofoo' },
      { path: 'd/e/deep', line: 1, column: 1, content: 'foo deep' },
    ]);
    expect(binaryMatches).toEqual([{ path: 'bin' }]);
  });

  // Windows file names cannot hold ':' or a newline.
  it.skipIf(process.platform === 'win32')('reads paths with a colon and a newline', async () => {
    const odd = 'odd: name\nline';
    await writeFile(join(repo.workdir, odd), 'foo odd\r\n');
    await run(['add', '--', odd]);
    await run(['commit', '-m', 'odd']);
    try {
      expect((await grep(repo, 'foo', { paths: odd })).matches).toEqual([
        { path: odd, line: 1, column: 1, content: 'foo odd\r' },
      ]);
      expect(await grepFiles(repo, 'foo', { revs: 'HEAD', paths: odd })).toEqual([
        { path: odd, rev: 'HEAD' },
      ]);
    } finally {
      await run(['reset', '--hard', 'HEAD~1']);
    }
  });

  it('returns empty lists when nothing matches', async () => {
    expect(await grep(repo, 'zzz')).toEqual({ matches: [], binaryMatches: [] });
    expect(await grepFiles(repo, 'zzz')).toEqual([]);
  });

  it('applies the matching options', async () => {
    const lines = async (o: GrepLinesOpts, p: string | string[] = 'foo') =>
      (await grep(repo, p, { paths: 'a', ...o })).matches.map((m) => m.content);
    expect(await lines({ ignoreCase: true })).toEqual(['foo bar', 'baz Foo']);
    expect(await lines({ invertMatch: true })).toEqual(['baz Foo', 'nothing']);
    const inverted = await grep(repo, 'foo', { paths: 'a', invertMatch: true });
    expect(inverted.matches.map((m) => m.column)).toEqual([1, 1]);
    expect(await lines({ wordRegexp: true }, 'fo')).toEqual([]);
    expect(await lines({ patternType: 'extended' }, 'fo+ |^no')).toEqual(['foo bar', 'nothing']);
    expect(await lines({ patternType: 'fixed' }, 'o+')).toEqual([]);
    expect(await lines({}, ['bar', 'nothing'])).toEqual(['foo bar', 'nothing']);
    expect(await lines({ allMatch: true }, ['bar', 'zzz'])).toEqual([]);
    expect(await lines({ onlyMatching: true, ignoreCase: true })).toEqual(['foo', 'Foo']);
    const columns = await grep(repo, 'o', { paths: 'a', onlyMatching: true });
    const got = columns.matches.map((m) => [m.line, m.column]);
    // Git before 2.55 counts later matches on a line from the end of the previous one.
    if (version[0] > 2 || version[1] >= 55) {
      expect(got).toEqual([
        [1, 2],
        [1, 3],
        [2, 6],
        [2, 7],
        [3, 2],
      ]);
    } else {
      expect(got.map(([line]) => line)).toEqual([1, 1, 2, 2, 3]);
    }
  });

  it('overrides the configured pattern type', async () => {
    await run(['config', 'grep.patternType', 'fixed']);
    try {
      expect((await grep(repo, 'f.o', { paths: 'a' })).matches).toHaveLength(1);
    } finally {
      await run(['config', '--unset', 'grep.patternType']);
    }
  });

  it('stops after maxCount lines per file', async () => {
    if (version[0] === 2 && version[1] < 38) {
      return;
    }
    const { matches } = await grep(repo, 'o', { paths: 'a', maxCount: 1 });
    expect(matches.map((m) => m.line)).toEqual([1]);
  });

  it('limits the search to paths and depth', async () => {
    const paths = async (o: GrepLinesOpts) =>
      (await grep(repo, 'foo', o)).matches.map((m) => m.path);
    expect(await paths({ paths: ['d', '-dash'] })).toEqual(['-dash', 'd/c', 'd/e/deep']);
    expect(await paths({ paths: 'd', maxDepth: 0 })).toEqual(['d/c']);
  });

  it('handles binary files', async () => {
    expect((await grep(repo, 'foo', { paths: 'bin', binary: 'skip' })).binaryMatches).toEqual([]);
    const text = await grep(repo, 'foo', { paths: 'bin', binary: 'text' });
    expect(text.matches).toEqual([{ path: 'bin', line: 1, column: 3, content: 'x\0foo' }]);
    expect(await grepFiles(repo, 'foo', { paths: 'bin' })).toEqual([{ path: 'bin' }]);
    expect(await grepFiles(repo, 'foo', { paths: 'bin', binary: 'skip' })).toEqual([]);
  });

  it('searches revisions and reports the revision and the path in its tree', async () => {
    await writeFile(join(repo.workdir, 'a'), 'changed\n');
    await run(['commit', '-am', 'second']);
    try {
      const { matches, binaryMatches } = await grep(repo, 'foo', {
        revs: ['HEAD~1', 'HEAD~1:d'],
        paths: ['a', 'bin', 'c', 'd/c'],
      });
      expect(matches.map((m) => [m.rev, m.path])).toEqual([
        ['HEAD~1', 'a'],
        ['HEAD~1', 'd/c'],
        ['HEAD~1:d', 'c'],
      ]);
      expect(binaryMatches).toEqual([{ rev: 'HEAD~1', path: 'bin' }]);
      expect(await grepFiles(repo, 'foo', { revs: 'HEAD~1', paths: 'a' })).toEqual([
        { rev: 'HEAD~1', path: 'a' },
      ]);
    } finally {
      await run(['reset', '--hard', 'HEAD~1']);
    }
  });

  it('searches blobs and trees named in revs', async () => {
    const blob = await grep(repo, 'foo', { revs: 'HEAD:a' });
    expect(blob.matches).toEqual([
      { rev: 'HEAD:a', path: '', line: 1, column: 1, content: 'foo bar' },
    ]);
    const tree = await grepFiles(repo, 'foo', { revs: 'HEAD^{tree}', paths: 'd' });
    expect(tree).toEqual([
      { rev: 'HEAD^{tree}', path: 'd/c' },
      { rev: 'HEAD^{tree}', path: 'd/e/deep' },
    ]);
    const without = await grepFiles(repo, 'bar', { revs: 'HEAD', paths: 'd', withoutMatch: true });
    expect(without.map((f) => f.path)).toEqual(['d/c', 'd/e/deep']);
  });

  it('leaves submodules out unless asked, whatever submodule.recurse says', async () => {
    const sub = (await initRepo(git, join(tempDir, 'sub'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await writeFile(join(sub.workdir, 'sf'), 'foo in sub\n');
    await raw(sub, ['add', 'sf']);
    await raw(sub, ['commit', '-m', 'sub']);
    await run(['-c', 'protocol.file.allow=always', 'submodule', 'add', sub.workdir, 'sm']);
    await run(['commit', '-m', 'add sm']);
    await run(['config', 'submodule.recurse', 'true']);
    try {
      const paths = async (o: GrepLinesOpts) =>
        (await grep(repo, 'foo', { paths: 'sm', ...o })).matches.map((m) => m.path);
      expect(await paths({})).toEqual([]);
      expect(await paths({ recurseSubmodules: true })).toEqual(['sm/sf']);
      expect((await grepFiles(repo, 'foo', { untracked: true, paths: 'sm' })).length).toBe(0);
    } finally {
      await run(['config', '--unset', 'submodule.recurse']);
      await run(['reset', '--hard', 'HEAD~1']);
      await rm(join(repo.workdir, 'sm'), { recursive: true, force: true });
      await rm(join(repo.workdir, '.git', 'modules'), { recursive: true, force: true });
    }
  });

  it('searches the index or untracked files', async () => {
    await writeFile(join(repo.workdir, 'a'), 'foo bar\nbaz Foo\nnothing\nindexed foo\n');
    await run(['add', 'a']);
    await writeFile(join(repo.workdir, 'a'), 'foo bar\n');
    await writeFile(join(repo.workdir, 'new'), 'foo new\n');
    await writeFile(join(repo.workdir, '.gitignore'), 'ignored\n');
    await writeFile(join(repo.workdir, 'ignored'), 'foo ignored\n');
    try {
      const cached = await grep(repo, 'foo', { cached: true, paths: 'a' });
      expect(cached.matches.map((m) => m.content)).toEqual(['foo bar', 'indexed foo']);
      const files = async (o: Parameters<typeof grepFiles>[2]) =>
        (await grepFiles(repo, 'foo', { paths: ['new', 'ignored'], ...o })).map((f) => f.path);
      expect(await files({})).toEqual([]);
      expect(await files({ untracked: true })).toEqual(['new']);
      expect(await files({ untracked: true, excludeStandard: false })).toEqual(['ignored', 'new']);
      expect(await files({ untracked: true, excludeStandard: true })).toEqual(['new']);
    } finally {
      await run(['reset', '--hard']);
      await rm(join(repo.workdir, 'new'));
      await rm(join(repo.workdir, 'ignored'));
      await rm(join(repo.workdir, '.gitignore'));
    }
  });

  it('lists files without a match', async () => {
    const files = await grepFiles(repo, 'foo', { withoutMatch: true, paths: ['a', 'd'] });
    expect(files).toEqual([]);
    expect(await grepFiles(repo, 'bar', { withoutMatch: true, paths: ['a', 'd'] })).toEqual([
      { path: 'd/c' },
      { path: 'd/e/deep' },
    ]);
  });

  it('reports paths from the top of the tree whatever grep.fullName says', async () => {
    await run(['config', 'grep.fullName', 'false']);
    try {
      const { matches } = await grep(repo, 'foo', { paths: 'd/e' });
      expect(matches.map((m) => m.path)).toEqual(['d/e/deep']);
    } finally {
      await run(['config', '--unset', 'grep.fullName']);
    }
  });

  it('accepts patterns that start with a dash', async () => {
    await writeFile(join(repo.workdir, 'a'), '-x line\n');
    try {
      expect((await grep(repo, '-x', { paths: 'a' })).matches).toHaveLength(1);
    } finally {
      await run(['checkout', '--', 'a']);
    }
  });

  it('fails for an unknown revision', async () => {
    await expect(grep(repo, 'foo', { revs: 'nope' })).rejects.toBeInstanceOf(GitError);
  });

  it('throws when Git cannot read an object instead of returning a partial result', async () => {
    const broken = (await initRepo(git, join(tempDir, 'unreadable'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await writeFile(join(broken.workdir, 'f.txt'), 'needle\n');
    await writeFile(join(broken.workdir, 'g.txt'), 'needle too\n');
    expect((await raw(broken, ['add', '--', '.'])).exitCode).toBe(0);
    expect((await raw(broken, ['commit', '-m', 'one'])).exitCode).toBe(0);
    const blob = (await raw(broken, ['rev-parse', 'HEAD:f.txt'])).stdout.trim();
    await rm(join(broken.workdir, '.git', 'objects', blob.slice(0, 2), blob.slice(2)));
    await expect(grep(broken, 'needle', { revs: 'HEAD' })).rejects.toBeInstanceOf(GitError);
    await expect(grepFiles(broken, 'needle', { revs: 'HEAD' })).rejects.toBeInstanceOf(GitError);
    await expect(grep(broken, 'none', { revs: 'HEAD' })).rejects.toBeInstanceOf(GitError);
  });

  it('passes onlyMatching with invertMatch, where Git reports whole lines', async () => {
    const both = await grep(repo, 'foo', { onlyMatching: true, invertMatch: true });
    expect(both).toEqual(await grep(repo, 'foo', { invertMatch: true }));
  });

  it('refuses arguments before Git runs', async () => {
    const refused: GrepLinesOpts[] = [
      { revs: '-x' },
      { revs: '' },
      // @ts-expect-error -- the types refuse this combination too
      { cached: true, untracked: true },
      // @ts-expect-error -- the types refuse this combination too
      { revs: 'HEAD', cached: true },
      // @ts-expect-error -- the types refuse this combination too
      { excludeStandard: false },
      { maxDepth: -2 },
      { maxCount: -1 },
      { maxCount: 1.5 },
      // @ts-expect-error -- the types refuse this combination too
      { recurseSubmodules: true, untracked: true },
      { patternType: 'pcre' as 'perl' },
      { binary: 'none' as 'skip' },
    ];
    for (const opts of refused) {
      await expect(grep(repo, 'foo', opts)).rejects.toBeInstanceOf(GitArgumentError);
    }
    await expect(grep(repo, [])).rejects.toBeInstanceOf(GitArgumentError);
    await expect(grepFiles(repo, [])).rejects.toBeInstanceOf(GitArgumentError);
    // @ts-expect-error -- the types refuse this combination too
    await expect(grepFiles(repo, 'foo', { cached: true, untracked: true })).rejects.toThrow(
      /grepFiles\.cached-untracked/,
    );
    // @ts-expect-error -- the types refuse this combination too
    await expect(grepFiles(repo, 'foo', { excludeStandard: true })).rejects.toThrow(
      /grepFiles\.excludeStandard-untracked/,
    );
  });

  it('reports output it cannot parse', () => {
    expect(() => parseGrepOutput('a\0x\x001\0t\n')).toThrow(GitError);
    expect(() => parseGrepOutput('a\x001\x001\0t')).toThrow(GitError);
    expect(() => parseGrepOutput('a\x001\x001\0t\n', ['HEAD'])).toThrow(GitError);
    // A binary report for `b matches\ny` runs into the next record.
    expect(() =>
      parseGrepOutput('Binary file b matches\ny matches\nBinary file c matches\nd\x001\x001\0t\n'),
    ).toThrow(GitError);
  });

  it('reads a path with a newline that no binary report precedes', () => {
    expect(parseGrepOutput('x\nBinary file c matches\nd\x001\x001\0t\n').matches).toEqual([
      { path: 'x\nBinary file c matches\nd', line: 1, column: 1, content: 't' },
    ]);
  });

  it('reads no binary reports when Git prints none', () => {
    expect(parseGrepOutput('Binary file b matches\nx\x001\x001\0t\n', [], false)).toEqual({
      matches: [{ path: 'Binary file b matches\nx', line: 1, column: 1, content: 't' }],
      binaryMatches: [],
    });
  });

  it('parses many paths that start like a binary report quickly', () => {
    const output = 'Binary file x/f\x001\x001\0t\n'.repeat(40_000);
    const started = performance.now();
    expect(parseGrepOutput(output).matches).toHaveLength(40_000);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('parses many binary reports quickly', () => {
    const output = 'Binary file b matches\n'.repeat(200_000);
    const started = performance.now();
    expect(parseGrepOutput(output).binaryMatches).toHaveLength(200_000);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('parses a long output quickly, with a binary report at the end', () => {
    const records = 'a\x001\x001\0foo\n'.repeat(50000);
    const started = Date.now();
    const result = parseGrepOutput(`${records}Binary file bin matches\n`);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(result.matches).toHaveLength(50000);
    expect(result.binaryMatches).toEqual([{ path: 'bin' }]);
  });
});
