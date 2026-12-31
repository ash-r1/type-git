/**
 * Real-Git tests for `remotes` on fetch (`git fetch --multiple`) and for a remote group in
 * `remote`: what each fetches, the porcelain ref updates of both, and the combinations Git refuses.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { fetch } from './fetch.js';
import { version } from './git/version.js';
import { raw } from './repository.js';

describe('fetch from several remotes', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;
  let fetchPorcelain = false;

  async function run(target: WorktreeRepo, argv: string[]): Promise<string> {
    const result = await raw(target, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  async function repository(name: string): Promise<WorktreeRepo> {
    return (await initRepo(git, join(tempDir, `${name}-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
  }

  async function commit(target: WorktreeRepo, content: string): Promise<string> {
    await writeFile(join(target.workdir, 'f'), content);
    await run(target, ['add', 'f']);
    await run(target, ['commit', '-q', '-m', content.trim()]);
    return run(target, ['rev-parse', 'HEAD']);
  }

  /** Two upstreams with commits, and a repository with remotes one, two and group pair. */
  async function setup(): Promise<{ one: string; two: string; repo: WorktreeRepo }> {
    counter += 1;
    const up1 = await repository('one');
    await commit(up1, 'a\n');
    const one = await commit(up1, 'b\n');
    const up2 = await repository('two');
    const two = await commit(up2, 'c\n');
    const repo = await repository('work');
    await run(repo, ['remote', 'add', 'one', `file://${up1.workdir}`]);
    await run(repo, ['remote', 'add', 'two', `file://${up2.workdir}`]);
    await run(repo, ['config', 'remotes.pair', 'one two']);
    return { one, two, repo };
  }

  async function tip(repo: WorktreeRepo, ref: string): Promise<string | undefined> {
    const result = await raw(repo, ['rev-parse', '--verify', '--quiet', ref]);
    return result.exitCode === 0 ? result.stdout.trim() : undefined;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-fetch-remotes-'));
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    // Git 2.41 added fetch --porcelain
    const [major = 0, minor = 0] = (await version(git)).split('.').map(Number);
    fetchPorcelain = major > 2 || (major === 2 && minor >= 41);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('remotes fetches each named remote, one at a time or in parallel', async () => {
    const { one, two, repo } = await setup();
    await fetch(repo, { remotes: ['one', 'two'] });
    expect(await tip(repo, 'refs/remotes/one/main')).toBe(one);
    expect(await tip(repo, 'refs/remotes/two/main')).toBe(two);

    const parallel = await setup();
    await fetch(parallel.repo, { remotes: ['two', 'one'], jobs: 2 });
    expect(await tip(parallel.repo, 'refs/remotes/one/main')).toBe(parallel.one);
    expect(await tip(parallel.repo, 'refs/remotes/two/main')).toBe(parallel.two);
  });

  it('remotes leaves out the remotes it does not name', async () => {
    const { one, repo } = await setup();
    await fetch(repo, { remotes: ['one'] });
    expect(await tip(repo, 'refs/remotes/one/main')).toBe(one);
    expect(await tip(repo, 'refs/remotes/two/main')).toBeUndefined();
  });

  it('a remote group is fetched by remote and inside remotes', async () => {
    const { one, two, repo } = await setup();
    await fetch(repo, { remote: 'pair' });
    expect(await tip(repo, 'refs/remotes/one/main')).toBe(one);
    expect(await tip(repo, 'refs/remotes/two/main')).toBe(two);

    const grouped = await setup();
    await fetch(grouped.repo, { remotes: ['pair', 'one'] });
    expect(await tip(grouped.repo, 'refs/remotes/two/main')).toBe(grouped.two);
  });

  it('a remote group with a refspec is Git error', async () => {
    const { repo } = await setup();
    const error = await fetch(repo, { remote: 'pair', refspec: 'main' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).context.stderr).toMatch(/group and specifying refspecs/i);
  });

  it('remotes with porcelain returns the ref updates of every remote', async (context) => {
    if (!fetchPorcelain) {
      context.skip();
    }
    for (const jobs of [1, 2]) {
      const { one, two, repo } = await setup();
      const updates = await fetch(repo, { remotes: ['one', 'two'], jobs, porcelain: true });
      expect(updates).toEqual(
        expect.arrayContaining([
          { status: 'new', oldOid: null, newOid: one, ref: 'refs/remotes/one/main' },
          { status: 'new', oldOid: null, newOid: two, ref: 'refs/remotes/two/main' },
        ]),
      );
      expect(updates).toHaveLength(2);
    }
  });

  it('Git does not pass depth on to the fetch of each remote', async () => {
    // Documented on FetchOpts.remotes: only some options reach the child fetches.
    const { repo } = await setup();
    await fetch(repo, { remotes: ['one'], depth: 1 });
    expect(await run(repo, ['rev-list', '--count', 'refs/remotes/one/main'])).toBe('2');
  });

  it('an unknown remote or group is Git error', async () => {
    const { repo } = await setup();
    const error = await fetch(repo, { remotes: ['one', 'nosuch'] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).context.stderr).toMatch(/no such remote or remote group: nosuch/i);
  });

  it('refuses an empty list, option-like names and the combinations Git refuses', async () => {
    const { repo } = await setup();
    await expect(fetch(repo, { remotes: [] })).rejects.toThrow(/remotes must name at least one/);
    await expect(fetch(repo, { remotes: ['one', ''] })).rejects.toThrow(/empty name/);
    await expect(fetch(repo, { remotes: ['one', '--all'] })).rejects.toThrow(GitArgumentError);
    const refused = [
      // @ts-expect-error -- remotes replaces remote
      () => fetch(repo, { remotes: ['one'], remote: 'two' }),
      // @ts-expect-error -- Git refuses --all with a repository argument
      () => fetch(repo, { remotes: ['one'], all: true }),
      // @ts-expect-error -- Git refuses --atomic with --multiple
      () => fetch(repo, { remotes: ['one'], atomic: true }),
      // @ts-expect-error -- Git refuses --filter with --multiple
      () => fetch(repo, { remotes: ['one'], filter: 'blob:none' }),
      // @ts-expect-error -- refspecs need a single remote
      () => fetch(repo, { remotes: ['one'], refspec: 'main' }),
    ];
    for (const call of refused) {
      await expect(call()).rejects.toThrow(GitArgumentError);
    }
    expect(await tip(repo, 'refs/remotes/one/main')).toBeUndefined();
  });
});
