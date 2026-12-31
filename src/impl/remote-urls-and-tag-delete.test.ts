/**
 * Real-Git tests for several URLs of a remote (`remote set-url --add/--delete/<oldurl>`,
 * `remote get-url --all`) and for deleting several tags in one `git tag -d`.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';

describe('remote URLs and tag deletion', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;

  async function repository(): Promise<WorktreeRepo> {
    counter += 1;
    const repo = (await initRepo(git, join(tempDir, `repo-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await tg.raw(repo, ['commit', '--allow-empty', '-m', 'base'], { throwOnNonZero: true });
    return repo;
  }

  async function lines(repo: WorktreeRepo, argv: string[]): Promise<string[]> {
    const result = await tg.raw(repo, argv);
    return result.stdout.split('\n').filter((line) => line !== '');
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-remote-urls-'));
    git = {
      runtime: createNodeAdapters(),
      env: {
        HOME: tempDir,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'T',
        GIT_AUTHOR_EMAIL: 't@e',
        GIT_COMMITTER_NAME: 'T',
        GIT_COMMITTER_EMAIL: 't@e',
      },
    };
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('adds push URLs and reads them all', async () => {
    const repo = await repository();
    await tg.remoteAdd(repo, 'origin', 'https://example.com/fetch.git');
    // Without a push URL, --push --all reads the fetch URL.
    expect(await tg.remoteGetUrl(repo, 'origin', { all: true, push: true })).toEqual([
      'https://example.com/fetch.git',
    ]);
    await tg.remoteSetUrl(repo, 'origin', 'https://a.example/x.git', { push: true, add: true });
    await tg.remoteSetUrl(repo, 'origin', 'https://b.example/x.git', { push: true, add: true });
    const all = await tg.remoteGetUrl(repo, 'origin', { all: true, push: true });
    expect(all).toEqual(['https://a.example/x.git', 'https://b.example/x.git']);
    expect(all).toEqual(await lines(repo, ['remote', 'get-url', '--all', '--push', 'origin']));
    expect(await tg.remoteGetUrl(repo, 'origin', { push: true })).toBe('https://a.example/x.git');
    expect((await tg.remoteList(repo))[0]?.pushUrls).toEqual(all);
    // A second fetch URL, read with --all only
    await tg.remoteSetUrl(repo, 'origin', 'https://example.com/second.git', { add: true });
    expect(await tg.remoteGetUrl(repo, 'origin', { all: true })).toEqual([
      'https://example.com/fetch.git',
      'https://example.com/second.git',
    ]);
    expect(await tg.remoteGetUrl(repo, 'origin')).toBe('https://example.com/fetch.git');
  });

  it('deletes the URLs that match, and replaces the one oldUrl matches', async () => {
    const repo = await repository();
    await tg.remoteAdd(repo, 'origin', 'https://example.com/fetch.git');
    for (const url of ['https://a.example/x.git', 'https://b.example/x.git']) {
      await tg.remoteSetUrl(repo, 'origin', url, { push: true, add: true });
    }
    await tg.remoteSetUrl(repo, 'origin', 'a\\.example', { push: true, delete: true });
    expect(await tg.remoteGetUrl(repo, 'origin', { all: true, push: true })).toEqual([
      'https://b.example/x.git',
    ]);
    // No match: Git fails ("could not unset").
    await expect(
      tg.remoteSetUrl(repo, 'origin', 'nomatch', { push: true, delete: true }),
    ).rejects.toBeInstanceOf(GitError);
    // Git refuses to delete every fetch URL.
    await expect(tg.remoteSetUrl(repo, 'origin', 'example', { delete: true })).rejects.toThrow(
      /Will not delete all non-push URLs/,
    );

    await tg.remoteSetUrl(repo, 'origin', 'https://example.com/second.git', { add: true });
    // Several fetch URLs: a plain set-url fails, oldUrl chooses the one to replace.
    await expect(
      tg.remoteSetUrl(repo, 'origin', 'https://example.com/new.git'),
    ).rejects.toBeInstanceOf(GitError);
    await tg.remoteSetUrl(repo, 'origin', 'https://example.com/new.git', { oldUrl: 'second' });
    expect(await tg.remoteGetUrl(repo, 'origin', { all: true })).toEqual([
      'https://example.com/fetch.git',
      'https://example.com/new.git',
    ]);
    // An oldUrl that matches several URLs fails as well.
    await expect(
      tg.remoteSetUrl(repo, 'origin', 'https://example.com/x.git', { oldUrl: 'example' }),
    ).rejects.toBeInstanceOf(GitError);
    await expect(
      tg.remoteSetUrl(repo, 'origin', 'https://example.com/x.git', { oldUrl: 'nomatch' }),
    ).rejects.toThrow(/No such URL found/);
  });

  it('refuses the combinations Git refuses, and a missing remote with all', async () => {
    const repo = await repository();
    await tg.remoteAdd(repo, 'origin', 'https://example.com/fetch.git');
    const refused = [
      // @ts-expect-error -- Git: --add --delete doesn't make sense
      () => tg.remoteSetUrl(repo, 'origin', 'x', { add: true, delete: true }),
      // @ts-expect-error -- Git takes no old URL with --add
      () => tg.remoteSetUrl(repo, 'origin', 'x', { add: true, oldUrl: 'y' }),
      // @ts-expect-error -- Git takes no old URL with --delete
      () => tg.remoteSetUrl(repo, 'origin', 'x', { delete: true, oldUrl: 'y' }),
      () => tg.remoteSetUrl(repo, 'origin', 'x', { oldUrl: '-y' }),
    ];
    for (const call of refused) {
      await expect(call()).rejects.toBeInstanceOf(GitArgumentError);
    }
    expect(await tg.remoteGetUrl(repo, 'origin', { all: true })).toEqual([
      'https://example.com/fetch.git',
    ]);
    // Git before 2.30 exits with 128 for a missing remote, which throws.
    const missing = tg.remoteGetUrl(repo, 'nope', { all: true, allowMissing: true });
    if (gitAtLeast(2, 30)) {
      await expect(missing).resolves.toBeUndefined();
    } else {
      await expect(missing).rejects.toMatchObject({ context: { exitCode: 128 } });
    }
    await expect(tg.remoteGetUrl(repo, 'nope', { all: true })).rejects.toBeInstanceOf(GitError);
  });

  it('deletes several tags in one call, the others too when one is missing', async () => {
    const repo = await repository();
    for (const name of ['a', 'b', 'c', 'd']) {
      await tg.tagCreate(repo, name);
    }
    await tg.tagDelete(repo, ['a', 'b']);
    expect(await tg.tagList(repo)).toEqual(['c', 'd']);
    const error = await tg.tagDelete(repo, ['c', 'nosuch']).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).message).toMatch(/tag 'nosuch' not found/);
    expect(await tg.tagList(repo)).toEqual(['d']);
    // A name given twice reaches Git twice: Git 2.25 deletes the tag and fails on the second,
    // later releases (2.56, 2.98) delete nothing and fail.
    await expect(tg.tagDelete(repo, ['d', 'd'])).rejects.toBeInstanceOf(GitError);
    const left = await tg.tagList(repo);
    expect([[], ['d']]).toContainEqual(left);
    if (left.length > 0) {
      await tg.tagDelete(repo, 'd');
    }
    // An empty list runs `git tag -d` alone, which deletes nothing.
    await tg.tagCreate(repo, 'e');
    await tg.tagDelete(repo, []);
    expect(await tg.tagList(repo)).toEqual(['e']);
    // `--` comes before the names, so one that starts with '-' is a name, not an option.
    // Without it Git would stop at the unknown option (exit 129) and delete nothing.
    const dashed = await tg.tagDelete(repo, ['e', '-x']).catch((e: unknown) => e);
    expect(dashed).toBeInstanceOf(GitError);
    expect((dashed as GitError).message).toMatch(/tag '-x' not found/);
    expect(await tg.tagList(repo)).toEqual([]);
  });
});
