/**
 * Real-Git tests for tagShow: one `git for-each-ref` call per lookup.
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { init } from './git/init.js';
import { openRepo } from './git/open.js';
import { raw } from './repository.js';
import { tagShow } from './tag.js';

describe('tagShow', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let head: string;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-tag-show-'));
    git = {
      runtime: createNodeAdapters(),
      home: tempDir,
      env: {
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'Tagger Name',
        GIT_AUTHOR_EMAIL: 'tagger@example.com',
        GIT_COMMITTER_NAME: 'Tagger Name',
        GIT_COMMITTER_EMAIL: 'tagger@example.com',
        GIT_COMMITTER_DATE: '1700000000 +0900',
      },
    };
    repo = (await init(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await run(['commit', '--allow-empty', '-m', 'first commit message']);
    head = await run(['rev-parse', 'HEAD']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('reads an annotated tag: the object it points to, its tagger and its message', async () => {
    await run(['tag', '-a', 'v1', '-m', 'Release 1\n\nbody line']);
    expect(await tagShow(repo, 'v1')).toEqual({
      name: 'v1',
      commit: head,
      annotated: true,
      message: 'Release 1\n\nbody line',
      tagger: {
        name: 'Tagger Name',
        email: 'tagger@example.com',
        date: new Date(1700000000 * 1000),
      },
    });
  });

  it('reads a lightweight tag without the commit message', async () => {
    await run(['tag', 'light']);
    expect(await tagShow(repo, 'light')).toEqual({ name: 'light', commit: head, annotated: false });
  });

  it('gives the object a tag of a tag points to, not the commit below it', async () => {
    await run(['tag', '-a', 'inner', '-m', 'inner']);
    await run(['tag', '-a', 'outer', '-m', 'outer', 'inner']);
    const inner = await run(['rev-parse', 'refs/tags/inner']);
    expect((await tagShow(repo, 'outer'))?.commit).toBe(inner);
  });

  it('resolves to undefined for a missing tag, a tag directory and a non-tag name', async () => {
    await run(['tag', 'rel/1']);
    expect(await tagShow(repo, 'missing')).toBeUndefined();
    // refs/tags/rel is only a prefix of refs/tags/rel/1.
    expect(await tagShow(repo, 'rel')).toBeUndefined();
    expect((await tagShow(repo, 'rel/1'))?.annotated).toBe(false);
    // A branch or HEAD is not a tag.
    expect(await tagShow(repo, 'main')).toBeUndefined();
    expect(await tagShow(repo, 'HEAD')).toBeUndefined();
  });

  it('refuses a name that cannot be a tag before Git runs', async () => {
    await expect(tagShow(repo, 'v*')).rejects.toBeInstanceOf(GitArgumentError);
    await expect(tagShow(repo, '')).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('runs Git once', async () => {
    const trace = join(tempDir, 'trace');
    const traced = (await openRepo(
      { ...git, env: { ...git.env, GIT_TRACE: trace } },
      repo.workdir,
    )) as WorktreeRepo;
    await writeFile(trace, '');
    await tagShow(traced, 'v1');
    const commands = (await readFile(trace, 'utf8'))
      .split('\n')
      .filter((line) => /trace: (built-in|exec|run_command): git /.test(line));
    expect(commands).toHaveLength(1);
    expect(commands[0]).toContain('for-each-ref');
  });
});
