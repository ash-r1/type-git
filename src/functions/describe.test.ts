/**
 * Real-Git tests for describe: the parsed tag, distance and object name, the description in the
 * form Git prints for the options, the marks of dirty and broken, contains and abbrev 0.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, describe as group, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { DescribeOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { describe } from './describe.js';
import { init } from './git/init.js';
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
    repo = (await init(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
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

  it('parses the tag, distance and object name', async () => {
    const result = await describe(repo);
    expect(result).toEqual({ description: gitDescribe([]), name: 'v1', distance: 2, commit: head });
    expect(result.description).toBe(`v1-2-g${head}`);
  });

  it('reads a tag name that itself looks like -<n>-g<hash>', async () => {
    const result = await describe(repo, undefined, { tags: true });
    expect(result).toMatchObject({ name: 'light-1-gabc', distance: 1, commit: head });
    expect(result.description).toBe(gitDescribe(['--tags']));
  });

  it('gives the short form for a tagged commit, and the long form with long', async () => {
    const tagged = await describe(repo, 'HEAD~2');
    expect(tagged).toMatchObject({ description: 'v1', name: 'v1', distance: 0 });
    expect(tagged.description).toBe(gitDescribe(['HEAD~2']));
    const long = await describe(repo, 'HEAD~2', { long: true });
    expect(long.description).toBe(gitDescribe(['--long', 'HEAD~2']));
    expect(long.description).toMatch(/^v1-0-g[0-9a-f]+$/);
    const tags = await describe(repo, 'HEAD~1', { tags: true });
    expect(tags).toMatchObject({ description: 'light-1-gabc', distance: 0 });
  });

  it('matches Git for the other filters', async () => {
    const cases: [DescribeOpts, string[]][] = [
      [{ all: true }, ['--all']],
      [{ abbrev: 12 }, ['--abbrev=12']],
      [{ candidates: 1, tags: true }, ['--candidates=1', '--tags']],
      [{ tags: true, match: 'v*' }, ['--tags', '--match=v*']],
      [{ tags: true, exclude: ['light*'] }, ['--tags', '--exclude=light*']],
      [{ firstParent: true }, ['--first-parent']],
    ];
    for (const [opts, args] of cases) {
      expect((await describe(repo, undefined, opts)).description).toBe(gitDescribe(args));
    }
    expect((await describe(repo, undefined, { all: true })).name).toBe('heads/main');
  });

  it('describes by object name with always when no tag matches', async () => {
    const result = await describe(repo, undefined, { always: true, match: 'none*' });
    expect(result).toEqual({ description: head, commit: head });
  });

  it('fails when no tag can describe the commit, or none points at it with exactMatch', async () => {
    await expect(describe(repo, undefined, { match: 'none*' })).rejects.toBeInstanceOf(GitError);
    await expect(describe(repo, undefined, { exactMatch: true })).rejects.toBeInstanceOf(GitError);
    expect((await describe(repo, 'HEAD~2', { exactMatch: true })).name).toBe('v1');
  });

  it('returns the tag alone with abbrev 0, and a name-rev expression with contains', async () => {
    expect(await describe(repo, undefined, { abbrev: 0 })).toEqual({
      description: 'v1',
      name: 'v1',
    });
    const contains = await describe(repo, 'HEAD~2', { contains: true });
    expect(contains).toEqual({ description: gitDescribe(['--contains', 'HEAD~2']) });
  });

  it('reports a changed working tree with dirty, keeping the mark in the description', async () => {
    expect(await describe(repo, undefined, { dirty: true })).toMatchObject({
      description: `v1-2-g${head}`,
      dirty: false,
    });
    await writeFile(join(repo.workdir, 'file'), 'changed\n');
    try {
      expect(await describe(repo, undefined, { dirty: true })).toEqual({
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
      expect(await describe(repo, undefined, { broken: true })).toMatchObject({
        description: `v1-2-g${head}-dirty`,
        dirty: true,
      });
    } finally {
      await run(['checkout', '--', 'file']);
    }
  });

  it('describes a blob by the commit that added it, with its path', async () => {
    const blob = await run(['rev-parse', 'HEAD:file']);
    const result = await describe(repo, blob);
    expect(result.description).toBe(gitDescribe([blob]));
    expect(result).toMatchObject({ name: 'v1', distance: 0, path: 'file' });
    expect(result.description).toBe('v1:file');
    const tagOnly = await describe(repo, blob, { abbrev: 0 });
    expect(tagOnly).toEqual({ description: 'v1:file', name: 'v1', path: 'file' });
    expect(tagOnly.description).toBe(gitDescribe(['--abbrev=0', blob]));
  });

  it('keeps the long form Git prints for a tag known under another name', async () => {
    await run(['tag', 'renamed', 'v1']);
    await run(['tag', '-d', 'v1']);
    try {
      const result = await describe(repo, 'HEAD~2');
      expect(result.description).toBe(gitDescribe(['HEAD~2']));
      expect(result).toMatchObject({ distance: 0 });
    } finally {
      await run(['tag', 'v1', 'renamed']);
      await run(['tag', '-d', 'renamed']);
    }
  });

  it('leaves name unset with abbrev 0 when the output ends like the long form', async () => {
    const odd = `v1-7-g${'a'.repeat(40)}`;
    await run(['tag', '-a', '-m', 'odd', odd, 'HEAD~2']);
    await run(['tag', 'renamed', 'v1']);
    await run(['tag', '-d', 'v1']);
    try {
      expect(await describe(repo, 'HEAD~2', { abbrev: 0, match: 'v1-*' })).toEqual({
        description: odd,
      });
      const forced = await describe(repo, 'HEAD~2', { abbrev: 0, match: 'renamed' });
      expect(forced.description).toBe(gitDescribe(['--abbrev=0', '--match=renamed', 'HEAD~2']));
      // Older Git (2.25, for one) prints the tag's own name alone here, without the long form.
      if (/-g[0-9a-f]{40}$/.test(forced.description)) {
        expect(forced.name).toBeUndefined();
      }
    } finally {
      await run(['tag', 'v1', 'renamed']);
      await run(['tag', '-d', 'renamed', odd]);
    }
  });

  // Windows file names cannot hold a newline.
  it.skipIf(process.platform === 'win32')('keeps a newline in the path of a blob', async () => {
    await writeFile(join(repo.workdir, 'a\nb'), 'newline path\n');
    await run(['add', 'a\nb']);
    await run(['commit', '-m', 'newline path']);
    try {
      const blob = await run(['rev-parse', 'HEAD:a\nb']);
      const result = await describe(repo, blob);
      expect(result).toMatchObject({ name: 'v1', path: 'a\nb' });
      expect(await describe(repo, blob, { abbrev: 0 })).toEqual({
        description: 'v1:a\nb',
        name: 'v1',
        path: 'a\nb',
      });
    } finally {
      await run(['reset', '--hard', 'HEAD~1']);
    }
  });

  it('leaves name unset with abbrev 0 and always, where it may be an object name', async () => {
    const result = await describe(repo, undefined, { abbrev: 0, always: true, match: 'none*' });
    expect(result.name).toBeUndefined();
    expect(result.description).toBe(gitDescribe(['--abbrev=0', '--always', '--match=none*']));
  });

  it('reports broken as false on a working tree that could be checked', async () => {
    expect(await describe(repo, undefined, { broken: true })).toMatchObject({
      dirty: false,
      broken: false,
    });
  });

  it('refuses arguments Git rejects or ignores, or that could not be parsed', async () => {
    const refused: [string | undefined, DescribeOpts][] = [
      ['HEAD', { dirty: true }],
      ['HEAD', { broken: true }],
      [undefined, { contains: true, long: true }],
      [undefined, { contains: true, dirty: true }],
      [undefined, { abbrev: 0, long: true }],
      [undefined, { abbrev: 0, dirty: true }],
      [undefined, { abbrev: 0, broken: true }],
      [undefined, { contains: true, broken: true }],
      [undefined, { contains: true, abbrev: 8 }],
      [undefined, { contains: true, candidates: 3 }],
      [undefined, { contains: true, exactMatch: true }],
      [undefined, { contains: true, firstParent: true }],
      [undefined, { contains: true, tags: true }],
      [undefined, { contains: true, all: true, match: 'v*' }],
      [undefined, { contains: true, all: true, exclude: 'v*' }],
      [undefined, { dirty: ':wip' }],
      [undefined, { dirty: '-not-broken', broken: true }],
      [undefined, { dirty: true, broken: '-dirty' }],
      [undefined, { dirty: '-x', broken: '-x' }],
      [undefined, { abbrev: 1.5 }],
      [undefined, { candidates: 2 ** 31 }],
      [undefined, { dirty: '' }],
      [undefined, { dirty: 'a' }],
      [undefined, { dirty: '-g1f' }],
      [undefined, { dirty: '-3-ga9ef4dd' }],
      [undefined, { dirty: 'a\nb' }],
      [undefined, { match: '' }],
      ['-x', {}],
      ['', {}],
    ];
    for (const [commitish, opts] of refused) {
      await expect(describe(repo, commitish, opts)).rejects.toBeInstanceOf(GitArgumentError);
    }
  });
});
