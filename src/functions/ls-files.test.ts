/**
 * Real-Git tests for lsFiles: the entries Git prints for each selector, read back with their tag,
 * index fields and line endings, and the combinations refused before Git runs.
 */

import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { LsFilesEntry, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { init } from './git/init.js';
import { openRepo } from './git/open.js';
import { lsFiles, parseLsFiles } from './ls-files.js';
import { raw } from './repository.js';

const WINDOWS = process.platform === 'win32';

describe('lsFiles', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;

  async function run(repo: WorktreeRepo, argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  /** A repository with two committed files, an ignored file and an untracked file. */
  async function fixture(): Promise<WorktreeRepo> {
    counter += 1;
    const repo = (await init(git, join(tempDir, `repo-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    const at = (name: string) => join(repo.workdir, name);
    await writeFile(at('.gitignore'), '*.log\n');
    await writeFile(at('a.txt'), 'a\n');
    await writeFile(at('-dash.txt'), 'dash\n');
    await run(repo, ['add', '.']);
    await run(repo, ['commit', '-m', 'init']);
    await writeFile(at('x.log'), 'log\n');
    await writeFile(at('u.txt'), 'u\n');
    return repo;
  }

  const paths = (entries: readonly { path: string }[]) => entries.map((entry) => entry.path).sort();

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-ls-files-'));
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[core]\n\tautocrlf = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('lists the cached files by default, with paths as Git stores them', async () => {
    const repo = await fixture();
    const names = WINDOWS
      ? ['日本語.txt', 'sp ace.txt']
      : ['日本語.txt', 'tab\tname', 'line\nname'];
    for (const name of names) {
      await writeFile(join(repo.workdir, name), 'x\n');
    }
    await run(repo, ['add', '--', ...names]);
    const entries = await lsFiles(repo);
    expect(paths(entries)).toEqual(['-dash.txt', '.gitignore', 'a.txt', ...names].sort());
    expect(entries.every((entry) => Object.keys(entry).join() === 'path')).toBe(true);
  });

  it('lists untracked files, leaving out ignored ones with excludeStandard', async () => {
    const repo = await fixture();
    expect(paths(await lsFiles(repo, { others: true }))).toEqual(['u.txt', 'x.log']);
    expect(paths(await lsFiles(repo, { others: true, excludeStandard: true }))).toEqual(['u.txt']);
    expect(paths(await lsFiles(repo, { others: true, exclude: ['u.*'] }))).toEqual(['x.log']);
    expect(
      paths(await lsFiles(repo, { others: true, ignored: true, excludeStandard: true })),
    ).toEqual(['x.log']);
  });

  it('lists an untracked directory once with directory, and leaves out empty ones', async () => {
    const repo = await fixture();
    await mkdir(join(repo.workdir, 'dir'));
    await writeFile(join(repo.workdir, 'dir', 'f.txt'), 'f\n');
    await mkdir(join(repo.workdir, 'empty'));
    const options = { others: true, directory: true, excludeStandard: true } as const;
    expect(paths(await lsFiles(repo, options))).toEqual(['dir/', 'empty/', 'u.txt']);
    expect(paths(await lsFiles(repo, { ...options, noEmptyDirectory: true }))).toEqual([
      'dir/',
      'u.txt',
    ]);
  });

  it('returns the mode, object and stage of each index entry, gitlinks included', async () => {
    const repo = await fixture();
    const head = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['update-index', '--add', '--cacheinfo', `160000,${head},sub`]);
    const entries = await lsFiles(repo, { stage: true });
    const blob = await run(repo, ['rev-parse', 'HEAD:a.txt']);
    expect(entries.find((entry) => entry.path === 'a.txt')).toEqual({
      path: 'a.txt',
      mode: '100644',
      object: blob,
      stage: 0,
    });
    expect(entries.filter((entry) => entry.mode === '160000')).toEqual([
      { path: 'sub', mode: '160000', object: head, stage: 0 },
    ]);
  });

  it('returns one entry per stage of an unmerged path', async () => {
    const repo = await fixture();
    await run(repo, ['checkout', '-q', '-b', 'side']);
    await writeFile(join(repo.workdir, 'a.txt'), 'side\n');
    await run(repo, ['commit', '-q', '-am', 'side']);
    await run(repo, ['checkout', '-q', 'main']);
    await writeFile(join(repo.workdir, 'a.txt'), 'main\n');
    await run(repo, ['commit', '-q', '-am', 'main']);
    expect((await raw(repo, ['merge', 'side'])).exitCode).not.toBe(0);
    const entries = await lsFiles(repo, { unmerged: true });
    expect(entries.map((entry) => [entry.path, entry.stage])).toEqual([
      ['a.txt', 1],
      ['a.txt', 2],
      ['a.txt', 3],
    ]);
    const tagged = await lsFiles(repo, { unmerged: true, tags: true });
    expect(tagged.map((entry) => entry.tag)).toEqual(['M', 'M', 'M']);
  });

  it('returns the status tag of modified, deleted and untracked entries', async () => {
    const repo = await fixture();
    await writeFile(join(repo.workdir, 'a.txt'), 'changed\n');
    await unlink(join(repo.workdir, '-dash.txt'));
    const entries = await lsFiles(repo, { modified: true, deleted: true, tags: true });
    expect(entries.map((entry) => [entry.tag, entry.path]).sort()).toEqual([
      ['C', '-dash.txt'],
      ['C', 'a.txt'],
      ['R', '-dash.txt'],
    ]);
    const untracked = await lsFiles(repo, { others: true, excludeStandard: true, tags: true });
    expect(untracked).toEqual([{ tag: '?', path: 'u.txt' }]);
  });

  it('returns the line endings and attributes, also with tags and stage', async () => {
    const repo = await fixture();
    await writeFile(join(repo.workdir, '.gitattributes'), '*.txt text=auto\ncrlf.txt -text\n');
    await writeFile(join(repo.workdir, 'crlf.txt'), 'one\r\ntwo\r\n');
    await writeFile(join(repo.workdir, 'mixed name.txt'), 'one\ntwo');
    await run(repo, ['add', '.gitattributes', 'crlf.txt', 'mixed name.txt']);
    const entries = await lsFiles(repo, { eol: true });
    expect(entries.find((entry) => entry.path === 'crlf.txt')?.eol).toEqual({
      index: 'crlf',
      worktree: 'crlf',
      attr: '-text',
    });
    expect(entries.find((entry) => entry.path === 'a.txt')?.eol).toEqual({
      index: 'lf',
      worktree: 'lf',
      attr: 'text=auto',
    });
    const all = await lsFiles(repo, { eol: true, tags: true, stage: true });
    const mixed = all.find((entry) => entry.path === 'mixed name.txt');
    expect(mixed).toMatchObject({ tag: 'H', mode: '100644', stage: 0 });
    expect(mixed?.eol.index).toBe('lf');
    // An untracked file has no index line endings.
    const untracked = await lsFiles(repo, { others: true, excludeStandard: true, eol: true });
    expect(untracked).toEqual([
      { path: 'u.txt', eol: { index: '', worktree: 'lf', attr: 'text=auto' } },
    ]);
  });

  it('errorUnmatch fails for a path that matches nothing; paths starting with a dash are paths', async () => {
    const repo = await fixture();
    expect(paths(await lsFiles(repo, { errorUnmatch: true, paths: ['-dash.txt'] }))).toEqual([
      '-dash.txt',
    ]);
    await expect(
      lsFiles(repo, { errorUnmatch: true, paths: ['missing.txt'] }),
    ).rejects.toBeInstanceOf(GitError);
    expect(await lsFiles(repo, { paths: ['missing.txt'] })).toEqual([]);
  });

  it('withTree lists the paths the index no longer has', async () => {
    const repo = await fixture();
    await run(repo, ['rm', '-q', '--cached', 'a.txt']);
    expect(paths(await lsFiles(repo))).not.toContain('a.txt');
    expect(paths(await lsFiles(repo, { withTree: 'HEAD' }))).toContain('a.txt');
  });

  it.skipIf(!gitAtLeast(2, 31))('deduplicate lists a path once', async () => {
    const repo = await fixture();
    await unlink(join(repo.workdir, 'a.txt'));
    const twice = await lsFiles(repo, { cached: true, deleted: true, paths: ['a.txt'] });
    expect(paths(twice)).toEqual(['a.txt', 'a.txt']);
    const once = await lsFiles(repo, {
      cached: true,
      deleted: true,
      deduplicate: true,
      paths: ['a.txt'],
    });
    expect(paths(once)).toEqual(['a.txt']);
  });

  it('lists the files under a handle opened at a subdirectory, with paths relative to it', async () => {
    const repo = await fixture();
    await mkdir(join(repo.workdir, 'sub'));
    await writeFile(join(repo.workdir, 'sub', 'f.txt'), 'f\n');
    await run(repo, ['add', 'sub/f.txt']);
    const sub = await openRepo(git, join(repo.workdir, 'sub'));
    expect(await lsFiles(sub as WorktreeRepo)).toEqual([{ path: 'f.txt' }]);
    expect(await lsFiles(sub as WorktreeRepo, { paths: ['f.txt'] })).toEqual([{ path: 'f.txt' }]);
  });

  it('reads paths outside a subdirectory handle and excludeFrom relative to it', async () => {
    const repo = await fixture();
    await mkdir(join(repo.workdir, 'sub'));
    await writeFile(join(repo.workdir, 'sub', 'f.txt'), 'f\n');
    await writeFile(join(repo.workdir, 'sub', 'g.tmp'), 'g\n');
    await writeFile(join(repo.workdir, 'sub', 'patterns'), '*.tmp\npatterns\n');
    await run(repo, ['add', 'sub/f.txt']);
    const sub = (await openRepo(git, join(repo.workdir, 'sub'))) as WorktreeRepo;
    // Git prints a path outside the handle's directory relative to it, with `../`.
    expect(await lsFiles(sub, { paths: ['../a.txt'] })).toEqual([{ path: '../a.txt' }]);
    expect(paths(await lsFiles(sub, { others: true, paths: ['..'] }))).toEqual([
      '../u.txt',
      '../x.log',
      'g.tmp',
      'patterns',
    ]);
    // Git reads a relative excludeFrom from the top of the working tree, not from the handle's
    // directory.
    await expect(lsFiles(sub, { others: true, excludeFrom: 'patterns' })).rejects.toThrow(GitError);
    expect(paths(await lsFiles(sub, { others: true, excludeFrom: 'sub/patterns' }))).toEqual([]);
    expect(
      paths(await lsFiles(sub, { others: true, excludeFrom: 'sub/patterns', paths: ['..'] })),
    ).toEqual(['../u.txt', '../x.log']);
  });

  it('lists the tracked files the exclude patterns match with ignored and cached', async () => {
    const repo = await fixture();
    await writeFile(join(repo.workdir, 'kept.log'), 'kept\n');
    await run(repo, ['add', '-f', 'kept.log']);
    expect(
      paths(await lsFiles(repo, { cached: true, ignored: true, excludeStandard: true })),
    ).toEqual(['kept.log']);
    expect(
      paths(await lsFiles(repo, { others: true, ignored: true, excludeStandard: true })),
    ).toEqual(['x.log']);
  });

  it.skipIf(!gitAtLeast(2, 29))('reads SHA-256 object names', async () => {
    counter += 1;
    const repo = (await init(git, join(tempDir, `repo-${counter}`), {
      initialBranch: 'main',
      objectFormat: 'sha256',
    })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'a.txt'), 'a\n');
    await run(repo, ['add', 'a.txt']);
    const object = await run(repo, ['rev-parse', ':a.txt']);
    expect(object).toMatch(/^[0-9a-f]{64}$/);
    expect(await lsFiles(repo, { stage: true, tags: true })).toEqual([
      { tag: 'H', mode: '100644', object, stage: 0, path: 'a.txt' },
    ]);
  });

  it.skipIf(!gitAtLeast(2, 35))('lists a sparse directory as one entry with sparse', async () => {
    const repo = await fixture();
    await mkdir(join(repo.workdir, 'in'));
    await mkdir(join(repo.workdir, 'out'));
    await writeFile(join(repo.workdir, 'in', 'a'), 'a\n');
    await writeFile(join(repo.workdir, 'out', 'b'), 'b\n');
    await run(repo, ['add', 'in', 'out']);
    await run(repo, ['commit', '-m', 'dirs']);
    await run(repo, ['sparse-checkout', 'init', '--cone', '--sparse-index']);
    await run(repo, ['sparse-checkout', 'set', 'in']);
    const sparse = await lsFiles(repo, { sparse: true, stage: true, tags: true });
    expect(sparse.find((entry) => entry.path === 'out/')).toMatchObject({
      tag: 'S',
      mode: '040000',
    });
    expect(paths(sparse)).not.toContain('out/b');
    // Without sparse, Git expands the sparse directory into its files.
    expect(paths(await lsFiles(repo))).toContain('out/b');
  });

  it.skipIf(WINDOWS)('applies exclude patterns and directory to killed files', async () => {
    const repo = await fixture();
    await mkdir(join(repo.workdir, 'x'));
    await writeFile(join(repo.workdir, 'x', 'y'), 'y\n');
    await mkdir(join(repo.workdir, 'z'));
    await run(repo, ['add', 'x/y', 'z/../a.txt']);
    await writeFile(join(repo.workdir, 'z.txt'), 'z\n');
    await run(repo, ['add', 'z.txt']);
    await rm(join(repo.workdir, 'x'), { recursive: true });
    await writeFile(join(repo.workdir, 'x'), 'file where a directory goes\n');
    await rm(join(repo.workdir, 'z.txt'));
    await mkdir(join(repo.workdir, 'z.txt'));
    await writeFile(join(repo.workdir, 'z.txt', 'r'), 'r\n');
    expect(paths(await lsFiles(repo, { killed: true }))).toEqual(['x', 'z.txt/r']);
    expect(paths(await lsFiles(repo, { killed: true, tags: true }))).toEqual(['x', 'z.txt/r']);
    expect((await lsFiles(repo, { killed: true, tags: true }))[0]?.tag).toBe('K');
    expect(paths(await lsFiles(repo, { killed: true, exclude: ['x'] }))).toEqual(['z.txt/r']);
    expect(paths(await lsFiles(repo, { killed: true, directory: true }))).toEqual(['x', 'z.txt/']);
  });

  it('tags skip-worktree entries S', async () => {
    const repo = await fixture();
    await run(repo, ['update-index', '--skip-worktree', 'a.txt']);
    const entries = await lsFiles(repo, { tags: true, paths: ['a.txt'] });
    expect(entries).toEqual([{ tag: 'S', path: 'a.txt' }]);
  });

  it('lists the files of an active submodule with recurseSubmodules', async () => {
    const repo = await fixture();
    const inner = await fixture();
    const result = await raw(repo, [
      '-c',
      'protocol.file.allow=always',
      'submodule',
      'add',
      '-q',
      inner.workdir,
      'sm',
    ]);
    expect(result.exitCode, result.stderr).toBe(0);
    const entries = await lsFiles(repo, { recurseSubmodules: true });
    expect(
      entries
        .filter((entry) => entry.path.startsWith('sm/'))
        .map((entry) => entry.path)
        .sort(),
    ).toEqual(['sm/-dash.txt', 'sm/.gitignore', 'sm/a.txt']);
    if (gitAtLeast(2, 36)) {
      // Git accepts --recurse-submodules with --stage from 2.36 (builtin/ls-files.c).
      const staged = await lsFiles(repo, { recurseSubmodules: true, stage: true });
      expect(staged.find((entry) => entry.path === 'sm/a.txt')?.stage).toBe(0);
    }
  });

  it('reads an attribute value longer than its column', async () => {
    const repo = await fixture();
    await writeFile(join(repo.workdir, '.gitattributes'), 'a.txt text=auto eol=crlf\n');
    const entries = await lsFiles(repo, { eol: true, paths: ['a.txt'] });
    expect(entries).toEqual([
      { path: 'a.txt', eol: { index: 'lf', worktree: 'lf', attr: 'text=auto eol=crlf' } },
    ]);
  });

  it('refuses the combinations Git refuses, before running Git', async () => {
    const repo = await fixture();
    const cases: [string[], object][] = [
      [['--ignored', '--others'], { ignored: true, others: true }],
      [['--with-tree=HEAD', '--stage'], { withTree: 'HEAD', stage: true }],
      [['--recurse-submodules', '--others'], { recurseSubmodules: true, others: true }],
      [
        ['--recurse-submodules', '--error-unmatch', 'a.txt'],
        { recurseSubmodules: true, errorUnmatch: true, paths: ['a.txt'] },
      ],
    ];
    for (const [argv, options] of cases) {
      expect((await raw(repo, ['ls-files', ...argv])).exitCode).not.toBe(0);
      await expect(lsFiles(repo, options as never)).rejects.toBeInstanceOf(GitArgumentError);
    }
    // Git 2.32 and later refuse --ignored without --others or --cached; earlier ones read it as --cached.
    await expect(
      // @ts-expect-error -- ignored needs others or cached
      lsFiles(repo, { ignored: true, excludeStandard: true }),
    ).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('refuses untracked entries in a listing with index fields', async () => {
    const repo = await fixture();
    // Git prints them without the fields, so they could not be told apart from the path.
    for (const options of [
      { others: true, stage: true },
      { killed: true, unmerged: true },
    ]) {
      await expect(lsFiles(repo, options as never), JSON.stringify(options)).rejects.toThrow(
        /lsFiles\.stage-/,
      );
    }
  });

  it('lists every index entry with stage, and only unmerged ones with unmerged', async () => {
    const repo = await fixture();
    const cached = paths(await lsFiles(repo));
    await unlink(join(repo.workdir, cached[0] as string));
    const listed = await lsFiles(repo, { deleted: true, stage: true, tags: true });
    // The deleted file appears twice: as an index entry (H) and as deleted (R).
    expect(paths(listed.filter((entry) => entry.tag === 'H'))).toEqual(cached);
    expect(listed.filter((entry) => entry.tag === 'R').map((entry) => entry.path)).toEqual([
      cached[0],
    ]);
    // No unmerged entries: unmerged narrows the cached listing to none.
    expect(await lsFiles(repo, { cached: true, unmerged: true })).toEqual([]);
  });

  it('refuses the combinations in which an option would change nothing', async () => {
    const repo = await fixture();
    const refused: object[] = [
      // Exclude patterns do not filter tracked files.
      { exclude: ['a.txt'] },
      { excludeStandard: true },
      { cached: true, excludeFrom: '.gitignore' },
      { directory: true },
      { others: true, noEmptyDirectory: true },
      { errorUnmatch: true },
      { deduplicate: true, tags: true },
      { withTree: '' },
      { others: true, excludeFrom: '' },
    ];
    for (const options of refused) {
      await expect(lsFiles(repo, options as never), JSON.stringify(options)).rejects.toBeInstanceOf(
        GitArgumentError,
      );
    }
    // The types refuse these two as well; Git ignores them there.
    await expect(
      // @ts-expect-error -- directory needs others or killed
      lsFiles(repo, { directory: true }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    await expect(
      // @ts-expect-error -- noEmptyDirectory needs directory
      lsFiles(repo, { others: true, noEmptyDirectory: true }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    // Git lists the tracked file despite the pattern.
    expect((await run(repo, ['ls-files', '--exclude=a.txt'])).split('\n')).toContain('a.txt');
  });

  it('refuses paths and patterns that are not arrays of strings', async () => {
    const repo = await fixture();
    await expect(lsFiles(repo, { paths: 'a.txt' as never })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(lsFiles(repo, { others: true, exclude: ['a\0b'] })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('refuses an empty path and passes an empty exclude pattern, as Git reads them', async () => {
    const repo = await fixture();
    // Git refuses an empty pathspec, and adds an empty exclude pattern that matches nothing.
    expect((await raw(repo, ['ls-files', '--', ''])).exitCode).not.toBe(0);
    await writeFile(join(repo.workdir, 'u.txt'), 'u\n');
    expect(await run(repo, ['ls-files', '-o', '--exclude='])).toBe(
      await run(repo, ['ls-files', '-o']),
    );
    await expect(lsFiles(repo, { paths: ['a.txt', ''] })).rejects.toThrow(GitArgumentError);
    expect(paths(await lsFiles(repo, { others: true, exclude: [''] }))).toEqual(
      paths(await lsFiles(repo, { others: true })),
    );
    // An empty pattern is a pattern to Git, so ignored accepts it and lists nothing.
    expect(await lsFiles(repo, { others: true, ignored: true, exclude: [''] })).toEqual([]);
  });

  it('rejects a record it cannot read instead of returning a wrong path', () => {
    expect(() => parseLsFiles('a.txt\0', { tags: true, stage: false, eol: false })).toThrow(
      GitError,
    );
    expect(() => parseLsFiles('H a.txt\0', { tags: false, stage: true, eol: false })).toThrow(
      GitError,
    );
    expect(parseLsFiles('', { tags: true, stage: true, eol: true })).toEqual([]);
  });

  it('types the fields that the options ask for', () => {
    const typesOnly = async (repo: WorktreeRepo, flag: boolean) => {
      const plain = await lsFiles(repo);
      // @ts-expect-error -- no mode without stage or unmerged
      void plain[0]?.mode;
      const staged = await lsFiles(repo, { stage: true, tags: true, eol: true });
      const entry = staged[0];
      if (entry) {
        const fields: [string, string, 0 | 1 | 2 | 3, string, string] = [
          entry.mode,
          entry.object,
          entry.stage,
          entry.tag,
          entry.eol.attr,
        ];
        void fields;
      }
      const unmerged = await lsFiles(repo, { unmerged: true });
      const stage: number | undefined = unmerged[0]?.stage;
      void stage;
      // A boolean flag makes the fields optional.
      const maybe = await lsFiles(repo, { stage: flag });
      // @ts-expect-error -- mode is optional when stage is a boolean
      const mode: string = maybe[0]!.mode;
      void mode;
      const general: LsFilesEntry[] = maybe;
      void general;
      // @ts-expect-error -- stage and others are refused together
      void lsFiles(repo, { stage: true, others: true });
      // @ts-expect-error -- an unknown key
      void lsFiles(repo, { stages: true });
    };
    expect(typeof typesOnly).toBe('function');
  });
});
