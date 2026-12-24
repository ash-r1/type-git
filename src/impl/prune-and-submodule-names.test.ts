/**
 * remotePrune() reports what --dry-run would prune, and submoduleList() reads a submodule's
 * .gitmodules entry by its name, which can differ from its path.
 */

import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';

const env = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};

describe('remotePrune dry run and submodule names', () => {
  let base: string;
  let git: GitContext;

  beforeAll(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-prune-submodule-')));
    git = { runtime: createNodeAdapters(), env };
  }, 60_000);

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('lists the branches a dry run would prune, and prunes none', async () => {
    const origin = await tg.init(git, join(base, 'origin'), { initialBranch: 'main' });
    await tg.raw(origin, ['commit', '--allow-empty', '-m', 'o']);
    await tg.raw(origin, ['branch', 'gone']);
    const clone = (await tg.clone(git, join(base, 'origin'), join(base, 'clone'))) as WorktreeRepo;
    await tg.raw(origin, ['branch', '-D', 'gone']);
    expect(await tg.remotePrune(clone, 'origin', { dryRun: true })).toEqual(['origin/gone']);
    expect(await tg.refExists(clone, 'refs/remotes/origin/gone')).toBe(true);
    expect(await tg.remotePrune(clone, 'origin')).toEqual(['origin/gone']);
    expect(await tg.refExists(clone, 'refs/remotes/origin/gone')).toBe(false);
    expect(await tg.remotePrune(clone, 'origin', { dryRun: true })).toEqual([]);
  });

  it('reads the URL and branch of a submodule whose name differs from its path', async () => {
    const sub = await tg.init(git, join(base, 'sub'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const parent = await tg.init(git, join(base, 'parent'), { initialBranch: 'main' });
    for (const [name, path] of [
      ['lib.core', 'vendor/core'],
      ['plain', 'plain'],
      ['paren', 'p (x)'],
    ] as const) {
      const added = await tg.raw(parent, [
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        '-q',
        '--name',
        name,
        '-b',
        'main',
        join(base, 'sub'),
        path,
      ]);
      expect(added.exitCode, added.stderr).toBe(0);
    }
    // As Git recorded it (the form of a local path differs between platforms).
    const url = (
      await tg.raw(parent, ['config', '-f', '.gitmodules', 'submodule.plain.url'])
    ).stdout.replace(/\r?\n$/, '');
    const list = await tg.submoduleList(parent);
    expect(list.map((e) => ({ name: e.name, path: e.path, url: e.url, branch: e.branch }))).toEqual(
      [
        { name: 'paren', path: 'p (x)', url, branch: 'main' },
        { name: 'plain', path: 'plain', url, branch: 'main' },
        { name: 'lib.core', path: 'vendor/core', url, branch: 'main' },
      ],
    );
    // A deinitialised submodule is listed without a describe part.
    const deinit = await tg.raw(parent, ['submodule', 'deinit', '-q', '-f', '--', 'p (x)']);
    expect(deinit.exitCode, deinit.stderr).toBe(0);
    const paren = (await tg.submoduleList(parent)).find((entry) => entry.name === 'paren');
    expect(paren).toMatchObject({ path: 'p (x)', url });
  });

  it('reads the fetch URL of a promisor remote, whose fetch line ends in its filter', async () => {
    const repo = await tg.init(git, join(base, 'promisor'), { initialBranch: 'main' });
    await tg.raw(repo, ['remote', 'add', 'c', 'https://fetch.example.test/c']);
    await tg.raw(repo, ['config', 'remote.c.pushurl', 'https://push.example.test/c']);
    await tg.raw(repo, ['config', 'remote.c.promisor', 'true']);
    await tg.raw(repo, ['config', 'remote.c.partialclonefilter', 'blob:none']);
    const [remote] = await tg.remoteList(repo);
    expect(remote).toMatchObject({
      name: 'c',
      fetchUrl: 'https://fetch.example.test/c',
      pushUrl: 'https://push.example.test/c',
    });
  });

  it('reads the paths Git reads when .gitmodules names a path twice or a describe has parentheses', async () => {
    const sub = await tg.init(git, join(base, 'sub2'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const parent = await tg.init(git, join(base, 'parent2'), { initialBranch: 'main' });
    const url = join(base, 'sub2');
    for (const path of ['a', 'a (heads/main)']) {
      const added = await tg.raw(parent, [
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        '-q',
        url,
        path,
      ]);
      expect(added.exitCode, added.stderr).toBe(0);
    }
    // " a (heads/main)" is submodule "a" with its describe part, and "a (heads/main) (heads/main)"
    // is the other one.
    const both = await tg.submoduleList(parent);
    expect(both.map((e) => e.path)).toEqual(['a', 'a (heads/main)']);

    // The later of two sections with one path wins, as in `git submodule foreach`.
    await tg.raw(parent, ['config', '-f', '.gitmodules', 'submodule.later.path', 'a']);
    await tg.raw(parent, [
      'config',
      '-f',
      '.gitmodules',
      'submodule.later.url',
      'https://later.test/x',
    ]);
    const later = (await tg.submoduleList(parent)).find((e) => e.path === 'a');
    expect(later).toMatchObject({ name: 'later', url: 'https://later.test/x' });
    const foreach = await tg.raw(parent, ['submodule', 'foreach', '-q', 'echo "$name"']);
    expect(foreach.stdout.split('\n')[0]).toBe('later');
  });

  it('splits off a describe part with parentheses from a path .gitmodules does not name', async () => {
    const sub = await tg.init(git, join(base, 'sub3'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    await tg.raw(sub, ['tag', '-a', '-m', 'rc', 'v1(rc)']);
    const parent = await tg.init(git, join(base, 'parent3'), { initialBranch: 'main' });
    const added = await tg.raw(parent, [
      '-c',
      'protocol.file.allow=always',
      'submodule',
      'add',
      '-q',
      join(base, 'sub3'),
      'sub',
    ]);
    expect(added.exitCode, added.stderr).toBe(0);
    for (const path of [' (x)', 'x (y)']) {
      const more = await tg.raw(parent, [
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        '-q',
        join(base, 'sub3'),
        path,
      ]);
      expect(more.exitCode, more.stderr).toBe(0);
    }
    await tg.raw(parent, ['commit', '-q', '-m', 'add']);
    // Git still reads .gitmodules from the index, as in a sparse checkout.
    await rm(join(base, 'parent3', '.gitmodules'));
    const list = await tg.submoduleList(parent);
    expect(list.map((e) => e.path)).toEqual([' (x)', 'sub', 'x (y)']);
  });

  it('reads .gitmodules as Git does: path order, ignored names and option-like values', async () => {
    const sub = await tg.init(git, join(base, 'sub4'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const parent = await tg.init(git, join(base, 'parent4'), { initialBranch: 'main' });
    const added = await tg.raw(parent, [
      '-c',
      'protocol.file.allow=always',
      'submodule',
      'add',
      '-q',
      join(base, 'sub4'),
      'p',
    ]);
    expect(added.exitCode, added.stderr).toBe(0);
    const gitmodules = join(base, 'parent4', '.gitmodules');
    const nameOf = async () => {
      const foreach = await tg.raw(parent, ['submodule', 'foreach', '-q', 'echo "$name"']);
      return foreach.stdout.split('\n')[0];
    };
    const cases: [string, { name: string; url?: string }][] = [
      // Section "p" starts first, but section "b" sets the last path.
      [
        '[submodule "p"]\n\turl = https://p.test/x\n[submodule "b"]\n\tpath = p\n\turl = https://b.test/x\n[submodule "p"]\n\tpath = p\n',
        { name: 'p', url: 'https://p.test/x' },
      ],
      [
        '[submodule "b"]\n\turl = https://b.test/x\n[submodule "p"]\n\tpath = p\n\turl = https://p.test/x\n[submodule "b"]\n\tpath = p\n',
        { name: 'b', url: 'https://b.test/x' },
      ],
      [
        '[submodule "p"]\n\tpath = p\n\turl = https://p.test/x\n[submodule "../x"]\n\tpath = p\n\turl = https://x.test/x\n',
        { name: 'p', url: 'https://p.test/x' },
      ],
      // Git ignores a URL that reads as an option: the entry has no url.
      ['[submodule "z"]\n\tpath = p\n\turl = -u\n', { name: 'z' }],
    ];
    for (const [text, expected] of cases) {
      await writeFile(gitmodules, text);
      expect(await nameOf()).toBe(expected.name);
      const [entry] = await tg.submoduleList(parent);
      expect(entry).toMatchObject({ path: 'p', ...expected });
      if (expected.url === undefined) {
        expect(entry).not.toHaveProperty('url');
      }
    }
  });

  it('reads the path when a describe part has spaces and parentheses', async () => {
    const sub = await tg.init(git, join(base, 'sub5'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const parent = await tg.init(git, join(base, 'parent5'), { initialBranch: 'main' });
    for (const path of ['lib', 'x (y)']) {
      const added = await tg.raw(parent, [
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        '-q',
        join(base, 'sub5'),
        path,
      ]);
      expect(added.exitCode, added.stderr).toBe(0);
    }
    // `git describe` prints the name in the tag object, which may hold spaces and " (".
    const lib = await tg.openRepo(git, join(base, 'parent5', 'lib'));
    const head = (await tg.raw(lib, ['rev-parse', 'HEAD'])).stdout.trim();
    const tagObject = `object ${head}\ntype commit\ntag rel (1\ntagger T <t@example.test> 0 +0000\n\nm\n`;
    await writeFile(join(base, 'tag-object'), tagObject);
    const written = await tg.raw(lib, [
      'hash-object',
      '-t',
      'tag',
      '-w',
      '--literally',
      join(base, 'tag-object'),
    ]);
    expect(written.exitCode, written.stderr).toBe(0);
    await tg.raw(lib, ['update-ref', 'refs/tags/v1', written.stdout.trim()]);
    const status = await tg.raw(parent, ['submodule', 'status']);
    expect(status.stdout).toContain(' lib (rel (1');
    const list = await tg.submoduleList(parent);
    expect(list.map((e) => e.path)).toEqual(['lib', 'x (y)']);
    // A handle on a subdirectory lists every submodule, relative to that directory.
    await mkdir(join(base, 'parent5', 'pkg'));
    const pkg = await tg.openRepo(git, join(base, 'parent5', 'pkg'));
    expect((await tg.submoduleList(pkg)).map((e) => e.path)).toEqual(['../lib', '../x (y)']);
    const literal = await tg.openRepo(
      { ...git, env: { ...env, GIT_LITERAL_PATHSPECS: '1' } },
      join(base, 'parent5'),
    );
    expect((await tg.submoduleList(literal)).map((e) => e.path)).toEqual(['lib', 'x (y)']);
    expect(list[0]?.url).toBe(join(base, 'sub5'));
  });
});
