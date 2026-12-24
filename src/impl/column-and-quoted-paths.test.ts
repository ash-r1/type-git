/**
 * tagList() and branchList() read one name per entry whatever the column.* configuration says,
 * and clean() returns the paths Git C-quotes in its messages decoded.
 */

import { writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import { compareVersions } from '../internal/version.js';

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

  it.skipIf(process.platform !== 'linux')(
    'keeps the quoted form of a cleaned name that is not valid UTF-8',
    async () => {
      const repo = await tg.init(git, join(base, 'latin1'), { initialBranch: 'main' });
      for (const byte of [0xe8, 0xe9]) {
        const name = Buffer.concat([
          Buffer.from(`${join(base, 'latin1')}/caf`),
          Buffer.from([byte]),
        ]);
        writeFileSync(name, 'x');
      }
      expect(await tg.clean(repo, { dryRun: true })).toEqual(['"caf\\350"', '"caf\\351"']);
    },
  );

  it('reads the commit subject when log.showSignature is set', async () => {
    const work = join(base, 'signed');
    const repo = await tg.init(git, work, { initialBranch: 'main' });
    // With SSH signatures (Git 2.34 and later) Git prints "No signature" even for an unsigned
    // commit, above the subject.
    if (compareVersions(await tg.version(git), '2.34.0') < 0) {
      return;
    }
    await tg.raw(repo, ['config', 'gpg.format', 'ssh']);
    await tg.raw(repo, ['config', 'log.showSignature', 'true']);
    await writeFile(join(work, 'f'), 'x');
    await tg.add(repo, ['f']);
    const result = await tg.commit(repo, { message: 'plain subject' });
    expect(result.summary).toBe('plain subject');
  });
});
