/**
 * tagList() and branchList() read one name per entry whatever the column.* configuration says,
 * and clean() returns the paths Git C-quotes in its messages decoded.
 */

import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';

const env = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};

describe('column configuration and quoted paths', () => {
  let base: string;
  let git: GitContext;

  beforeAll(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-column-')));
    git = { runtime: createNodeAdapters(), env };
  }, 60_000);

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('lists tags and branches one per entry with column.ui=always', async () => {
    const repo = await tg.init(git, join(base, 'column'), { initialBranch: 'main' });
    await tg.raw(repo, ['commit', '-q', '--allow-empty', '-m', 'x']);
    for (const name of ['a', 'b', 'c']) {
      await tg.raw(repo, ['tag', name]);
      await tg.raw(repo, ['branch', `topic-${name}`]);
    }
    await tg.raw(repo, ['config', 'column.ui', 'always']);
    await tg.raw(repo, ['config', 'column.tag', 'always']);
    await tg.raw(repo, ['config', 'column.branch', 'always']);
    expect(await tg.tagList(repo)).toEqual(['a', 'b', 'c']);
    expect(await tg.tagList(repo, { lines: 1 })).toHaveLength(3);
    const branches = await tg.branchList(repo);
    expect(branches.map((branch) => branch.name)).toEqual([
      'main',
      'topic-a',
      'topic-b',
      'topic-c',
    ]);
  });

  it('decodes the paths that clean reports C-quoted', async () => {
    const repo = await tg.init(git, join(base, 'clean'), { initialBranch: 'main' });
    const work = join(base, 'clean');
    // Windows refuses a tab or a double quote in a file name.
    const special = process.platform === 'win32' ? [] : ['d\tx', 'q"z'];
    if (special.length > 0) {
      await mkdir(join(work, 'd\tx'));
      await writeFile(join(work, 'd\tx', 'f'), 'x');
      await writeFile(join(work, 'q"z'), 'x');
    }
    await writeFile(join(work, 'ü'), 'x');
    await writeFile(join(work, 'plain'), 'x');
    const expected = special.length > 0 ? ['d\tx/', 'plain', 'q"z', 'ü'] : ['plain', 'ü'];
    expect(await tg.clean(repo, { dryRun: true, directories: true })).toEqual(expected);
    await tg.raw(repo, ['config', 'core.quotePath', 'false']);
    expect(await tg.clean(repo, { dryRun: true, directories: true })).toEqual(expected);
    expect(await tg.clean(repo, { force: true, directories: true })).toEqual(expected);
  });
});
