/**
 * revParse list queries with an empty pattern: Git reads `--branches=`, `--tags=` and
 * `--remotes=` as the option without a pattern, `--glob=` as every ref, and `--exclude=` as
 * excluding nothing. type-git passes them on and returns the list.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';

describe('revParse list queries with an empty pattern', () => {
  let base: string;
  let repo: WorktreeRepo;

  async function native(argv: string[]): Promise<string[]> {
    const result = await tg.raw(repo, ['rev-parse', ...argv]);
    expect(result.exitCode).toBe(0);
    return result.stdout.split('\n').filter((line) => line.length > 0);
  }

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'type-git-rev-parse-empty-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: base, XDG_CONFIG_HOME: join(base, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(base, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    const git: GitContext = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(base, 'work'), { initialBranch: 'main' })) as WorktreeRepo;
    await tg.raw(repo, ['commit', '--allow-empty', '-m', 'first']);
    await tg.raw(repo, ['commit', '--allow-empty', '-m', 'second']);
    await tg.raw(repo, ['branch', 'other', 'HEAD~1']);
    await tg.raw(repo, ['tag', 'v1']);
    await tg.raw(repo, ['update-ref', 'refs/remotes/origin/main', 'HEAD~1']);
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('lists the refs for an empty branches, tags or remotes pattern, as Git does', async () => {
    const branches = await tg.revParse(repo, { branches: '' });
    expect(branches).toEqual(await native(['--branches=']));
    expect(branches).toEqual(await native(['--branches']));
    expect(branches).toHaveLength(2);
    expect(await tg.revParse(repo, { tags: '' })).toEqual(await native(['--tags']));
    expect(await tg.revParse(repo, { remotes: '' })).toEqual(await native(['--remotes']));
  });

  it('returns a list for an empty glob, which Git reads as every ref', async () => {
    const all = await tg.revParse(repo, { glob: '' });
    expect(Array.isArray(all)).toBe(true);
    expect(all).toEqual(await native(['--glob=']));
    expect(all).toHaveLength(4);
  });

  it('passes an empty exclude pattern, which excludes nothing', async () => {
    expect(await tg.revParse(repo, { branches: true, exclude: '' })).toEqual(
      await native(['--exclude=', '--branches']),
    );
    expect(await tg.revParse(repo, { all: true, exclude: '' })).toEqual(await native(['--all']));
  });
});
