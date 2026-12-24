/**
 * remotePrune() reports what --dry-run would prune, and submoduleList() reads a submodule's
 * .gitmodules entry by its name, which can differ from its path.
 */

import { mkdtemp, realpath, rm } from 'node:fs/promises';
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
  LANG: 'de_DE.UTF-8',
  LC_ALL: 'de_DE.UTF-8',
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
});
