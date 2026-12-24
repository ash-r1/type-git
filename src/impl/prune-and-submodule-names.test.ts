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
        { name: 'plain', path: 'plain', url, branch: 'main' },
        { name: 'lib.core', path: 'vendor/core', url, branch: 'main' },
      ],
    );
  });
});
