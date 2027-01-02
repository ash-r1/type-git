/**
 * Real-Git tests for describe: the description as Git prints it for the options, and with long
 * the tag, distance, object name and the marks of dirty and broken read apart.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, describe as group, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { DescribeOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { describe } from './describe.js';
import { raw } from './repository.js';

group('describe', () => {
  let tempDir: string;
  let git: GitContext;
  /** v1 (annotated) on the first commit, a lightweight tag light-1-gabc on the second, a third commit on top. */
  let repo: WorktreeRepo;
  let head: string;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.replace(/\n$/, '');
  }

  /** What `git describe` itself prints for the same arguments, as the reference. */
  function gitDescribe(args: string[]): string {
    return execFileSync('git', ['-C', repo.workdir, 'describe', ...args], {
      encoding: 'utf8',
      env: { ...process.env, ...git.env },
    }).replace(/\n$/, '');
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-describe-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'file'), 'one\n');
    await run(['add', 'file']);
    await run(['commit', '-m', 'one']);
    await run(['tag', '-a', 'v1', '-m', 'v1']);
    await run(['commit', '--allow-empty', '-m', 'two']);
    await run(['tag', 'light-1-gabc']);
    await run(['commit', '--allow-empty', '-m', 'three']);
    head = await run(['rev-parse', '--short', 'HEAD']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('returns what Git prints, running Git once without adding --long', async () => {
    expect(await describe(repo)).toEqual({ description: gitDescribe([]) });
    expect(await describe(repo, 'HEAD~2')).toEqual({ description: 'v1' });
    expect(await describe(repo, 'HEAD~2')).toEqual({ description: gitDescribe(['HEAD~2']) });
  });

  it('reads the tag, distance and object name apart with long', async () => {
    const result = await describe(repo, undefined, { long: true });
    expect(result).toEqual({
      description: gitDescribe(['--long']),
      name: 'v1',
      distance: 2,
      commit: head,
    });
    const tagged = await describe(repo, 'HEAD~2', { long: true });
    expect(tagged.description).toBe(gitDescribe(['--long', 'HEAD~2']));
    expect(tagged).toMatchObject({ name: 'v1', distance: 0 });
  });

  it('reads a tag name that itself looks like -<n>-g<hash> with long', async () => {
    const result = await describe(repo, undefined, { tags: true, long: true });
    expect(result).toMatchObject({ name: 'light-1-gabc', distance: 1, commit: head });
    expect(result.description).toBe(gitDescribe(['--tags', '--long']));
    const tagged = await describe(repo, 'HEAD~1', { tags: true });
    expect(tagged).toEqual({ description: 'light-1-gabc' });
  });

  it('matches Git for the other filters', async () => {
    const cases: [DescribeOpts, string[]][] = [
      [{ all: true }, ['--all']],
      [{ abbrev: 12 }, ['--abbrev=12']],
      [{ candidates: 1, tags: true }, ['--candidates=1', '--tags']],
      [{ tags: true, match: 'v*' }, ['--tags', '--match=v*']],
      [{ tags: true, exclude: ['light*'] }, ['--tags', '--exclude=light*']],
      [{ firstParent: true }, ['--first-parent']],
      [{ abbrev: 0 }, ['--abbrev=0']],
      [{ abbrev: 0, always: true, match: 'none*' }, ['--abbrev=0', '--always', '--match=none*']],
    ];
    for (const [opts, args] of cases) {
      expect(await describe(repo, undefined, opts)).toEqual({ description: gitDescribe(args) });
    }
    expect((await describe(repo, undefined, { all: true, long: true })).name).toBe('heads/main');
  });

  it('describes by object name with always when no tag matches', async () => {
    expect(await describe(repo, undefined, { always: true, match: 'none*' })).toEqual({
      description: head,
    });
    const long = await describe(repo, undefined, { always: true, match: 'none*', long: true });
    expect(long).toEqual({ description: head, commit: head });
  });

  it('fails when no tag can describe the commit, or none points at it with exactMatch', async () => {
    await expect(describe(repo, undefined, { match: 'none*' })).rejects.toBeInstanceOf(GitError);
    await expect(describe(repo, undefined, { exactMatch: true })).rejects.toBeInstanceOf(GitError);
    expect(await describe(repo, 'HEAD~2', { exactMatch: true })).toEqual({ description: 'v1' });
  });

  it('passes empty patterns to Git, which accepts them', async () => {
    // An empty match pattern matches no tag; an empty exclude pattern excludes none.
    await expect(describe(repo, undefined, { match: '' })).rejects.toMatchObject({
      kind: 'NonZeroExit',
    });
    expect(await describe(repo, undefined, { always: true, match: '' })).toEqual({
      description: head,
    });
    expect(await describe(repo, undefined, { match: ['', 'v*'] })).toEqual({
      description: gitDescribe(['--match=v*']),
    });
    expect(await describe(repo, undefined, { exclude: '' })).toEqual({
      description: gitDescribe([]),
    });
    await expect(describe(repo, undefined, { exclude: ['', '*'] })).rejects.toMatchObject({
      kind: 'NonZeroExit',
    });
  });

  it('returns a name-rev expression with contains', async () => {
    const contains = await describe(repo, 'HEAD~2', { contains: true });
    expect(contains).toEqual({ description: gitDescribe(['--contains', 'HEAD~2']) });
  });

  it('reports a changed working tree with dirty, keeping the mark in the description', async () => {
    expect(await describe(repo, undefined, { dirty: true, long: true })).toMatchObject({
      description: `v1-2-g${head}`,
      dirty: false,
    });
    await writeFile(join(repo.workdir, 'file'), 'changed\n');
    try {
      expect(await describe(repo, undefined, { dirty: true })).toEqual({
        description: `v1-2-g${head}-dirty`,
      });
      expect(await describe(repo, undefined, { dirty: true, long: true })).toEqual({
        description: `v1-2-g${head}-dirty`,
        name: 'v1',
        distance: 2,
        commit: head,
        dirty: true,
      });
      expect(await describe(repo, undefined, { dirty: '+', long: true })).toMatchObject({
        description: `v1-2-g${head}+`,
        dirty: true,
      });
      expect(await describe(repo, undefined, { broken: true, long: true })).toMatchObject({
        description: `v1-2-g${head}-dirty`,
        dirty: true,
      });
    } finally {
      await run(['checkout', '--', 'file']);
    }
  });

  it('describes a blob by the commit that added it, with its path', async () => {
    const blob = await run(['rev-parse', 'HEAD:file']);
    expect(await describe(repo, blob)).toEqual({ description: 'v1:file', path: 'file' });
    expect((await describe(repo, blob)).description).toBe(gitDescribe([blob]));
    const long = await describe(repo, blob, { long: true });
    expect(long.description).toBe(gitDescribe(['--long', blob]));
    expect(long).toMatchObject({ name: 'v1', distance: 0, path: 'file' });
    expect(await describe(repo, blob, { abbrev: 0 })).toEqual({
      description: gitDescribe(['--abbrev=0', blob]),
      path: 'file',
    });
  });

  it('keeps the long form Git prints for a tag known under another name', async () => {
    await run(['tag', 'renamed', 'v1']);
    await run(['tag', '-d', 'v1']);
    try {
      expect(await describe(repo, 'HEAD~2')).toEqual({ description: gitDescribe(['HEAD~2']) });
      const long = await describe(repo, 'HEAD~2', { long: true });
      expect(long.description).toBe(gitDescribe(['--long', 'HEAD~2']));
      expect(long).toMatchObject({ distance: 0 });
    } finally {
      await run(['tag', 'v1', 'renamed']);
      await run(['tag', '-d', 'renamed']);
    }
  });

  // Windows file names cannot hold a newline.
  it.skipIf(process.platform === 'win32')('keeps a newline in the path of a blob', async () => {
    await writeFile(join(repo.workdir, 'a\nb'), 'newline path\n');
    await run(['add', 'a\nb']);
    await run(['commit', '-m', 'newline path']);
    try {
      const blob = await run(['rev-parse', 'HEAD:a\nb']);
      expect(await describe(repo, blob)).toEqual({
        description: gitDescribe([blob]),
        path: 'a\nb',
      });
      expect(await describe(repo, blob, { long: true })).toMatchObject({
        name: 'v1',
        path: 'a\nb',
      });
    } finally {
      await run(['reset', '--hard', 'HEAD~1']);
    }
  });

  it('passes marks and abbrev 0 to Git without long, where nothing is read apart', async () => {
    const cases: [DescribeOpts, string[]][] = [
      [{ abbrev: 0, dirty: true }, ['--abbrev=0', '--dirty']],
      [{ abbrev: 0, broken: true }, ['--abbrev=0', '--broken']],
      [{ dirty: 'dev' }, ['--dirty=dev']],
      [{ dirty: '-x', broken: '-x' }, ['--dirty=-x', '--broken=-x']],
    ];
    for (const [opts, args] of cases) {
      expect(await describe(repo, undefined, opts)).toEqual({ description: gitDescribe(args) });
    }
  });

  it('types the result by long, so a state that was not read is not taken for clean', async () => {
    const opts: DescribeOpts = { dirty: true };
    const result = await describe(repo, undefined, opts);
    // @ts-expect-error Without a literal long: true, dirty may not have been read.
    expect(result.dirty).toBeUndefined();
    expect((await describe(repo, undefined, { dirty: true, long: true })).dirty).toBe(false);
  });

  it('reports broken as false on a working tree that could be checked', async () => {
    expect(await describe(repo, undefined, { broken: true, long: true })).toMatchObject({
      dirty: false,
      broken: false,
    });
  });

  it('passes the options Git ignores with contains', async () => {
    const expected = { description: gitDescribe(['--contains', 'HEAD~2']) };
    for (const opts of [
      { contains: true, abbrev: 8 },
      { contains: true, candidates: 3 },
      { contains: true, exactMatch: true },
      { contains: true, firstParent: true },
      { contains: true, tags: true },
      { contains: true, all: true, match: '*' },
      { contains: true, all: true, exclude: 'no-such-ref' },
    ] satisfies DescribeOpts[]) {
      expect(await describe(repo, 'HEAD~2', opts), JSON.stringify(opts)).toEqual(
        opts.all ? { description: gitDescribe(['--contains', '--all', 'HEAD~2']) } : expected,
      );
    }
    // With contains Git ignores dirty and broken, so a commit is accepted with them.
    expect(await describe(repo, 'HEAD~2', { contains: true, dirty: true })).toEqual(expected);
    expect(await describe(repo, 'HEAD~2', { contains: true, broken: true })).toEqual(expected);
    // The mark is never printed there, so the values that could not be read back pass too.
    for (const dirty of [':wip', '', 'a\nb']) {
      expect(await describe(repo, 'HEAD~2', { contains: true, dirty })).toEqual(expected);
    }
    expect(await describe(repo, 'HEAD~2', { contains: true, broken: ':x' })).toEqual(expected);
    // With all, Git before 2.55 ignores exclude; later Git applies it.
    const all = gitDescribe(['--contains', '--all', 'HEAD~2']);
    const tag = all.replace(/^tags\//, '').replace(/[~^].*$/, '');
    const excluded = await describe(repo, 'HEAD~2', { contains: true, all: true, exclude: tag });
    expect(excluded).toEqual({
      description: gitDescribe(['--contains', '--all', `--exclude=${tag}`, 'HEAD~2']),
    });
    if (!gitAtLeast(2, 55)) {
      expect(excluded.description).toBe(all);
    }
  });

  it('refuses arguments Git rejects, or that could not be parsed', async () => {
    const refused: [string | undefined, DescribeOpts][] = [
      ['HEAD', { dirty: true }],
      ['HEAD', { broken: true }],
      // @ts-expect-error -- the types refuse this combination too
      [undefined, { contains: true, long: true }],
      [undefined, { abbrev: 0, long: true }],
      [undefined, { dirty: ':wip' }],
      [undefined, { dirty: '-not-broken', broken: true, long: true }],
      [undefined, { dirty: true, broken: '-dirty', long: true }],
      [undefined, { dirty: '-x', broken: '-x', long: true }],
      [undefined, { abbrev: 1.5 }],
      [undefined, { candidates: 2 ** 31 }],
      [undefined, { dirty: '' }],
      [undefined, { dirty: 'a', long: true }],
      [undefined, { dirty: '-g1f', long: true }],
      [undefined, { dirty: '-3-ga9ef4dd', long: true }],
      [undefined, { dirty: 'a\nb' }],
      ['-x', {}],
      ['', {}],
    ];
    for (const [commitish, opts] of refused) {
      await expect(describe(repo, commitish, opts)).rejects.toBeInstanceOf(GitArgumentError);
    }
  });
});
