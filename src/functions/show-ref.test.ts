/**
 * Real-Git tests for showRef: --heads, --tags, --head, --dereference and patterns.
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
import { raw } from './repository.js';
import { showRef } from './show-ref.js';

describe('showRef', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let head: string;
  let tagObject: string;

  /** Runs a fixture command and fails loudly, so a broken fixture is not read as a result. */
  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-show-ref-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await run(['commit', '--allow-empty', '-m', 'one']);
    await run(['branch', 'domain']);
    await run(['tag', '-a', 'v1', '-m', 'annotated']);
    await run(['tag', 'light']);
    await run(['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    head = await run(['rev-parse', 'HEAD']);
    tagObject = await run(['rev-parse', 'refs/tags/v1']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('lists every ref without options', async () => {
    expect((await showRef(repo)).map((entry) => entry.name)).toEqual([
      'refs/heads/domain',
      'refs/heads/main',
      'refs/remotes/origin/main',
      'refs/tags/light',
      'refs/tags/v1',
    ]);
  });

  it('branches, tags and head select the listed refs', async () => {
    expect((await showRef(repo, { branches: true })).map((entry) => entry.name)).toEqual([
      'refs/heads/domain',
      'refs/heads/main',
    ]);
    expect((await showRef(repo, { tags: true })).map((entry) => entry.name)).toEqual([
      'refs/tags/light',
      'refs/tags/v1',
    ]);
    expect(
      (await showRef(repo, { branches: true, tags: true, head: true })).map((e) => e.name),
    ).toEqual(['HEAD', 'refs/heads/domain', 'refs/heads/main', 'refs/tags/light', 'refs/tags/v1']);
  });

  it('dereference reads the target of annotated tags into peeled', async () => {
    expect(await showRef(repo, { tags: true, dereference: true })).toEqual([
      { name: 'refs/tags/light', hash: head },
      { name: 'refs/tags/v1', hash: tagObject, peeled: head },
    ]);
    expect(await showRef(repo, { tags: true })).toEqual([
      { name: 'refs/tags/light', hash: head },
      { name: 'refs/tags/v1', hash: tagObject },
    ]);
  });

  it('patterns match the end of the name at a slash boundary', async () => {
    expect((await showRef(repo, { patterns: ['main'] })).map((entry) => entry.name)).toEqual([
      'refs/heads/main',
      'refs/remotes/origin/main',
    ]);
    expect(
      (await showRef(repo, { branches: true, patterns: ['main', 'v1'] })).map((e) => e.name),
    ).toEqual(['refs/heads/main']);
  });

  it('returns an empty array when nothing matches, including an option-like pattern', async () => {
    expect(await showRef(repo, { patterns: ['missing'] })).toEqual([]);
    expect(await showRef(repo, { patterns: ['-x'] })).toEqual([]);
    expect(await showRef(repo, { patterns: [''] })).toEqual([]);
  });

  it('refuses a pattern list that is not an array of strings', async () => {
    await expect(showRef(repo, { patterns: 'main' as never })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('returns an empty array in a repository with no refs, even with head', async () => {
    const empty = (await initRepo(git, join(tempDir, 'empty'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    expect(await showRef(empty)).toEqual([]);
    expect(await showRef(empty, { head: true })).toEqual([]);
  });

  it('leaves out a symbolic ref whose target is missing', async () => {
    await run(['symbolic-ref', 'refs/heads/dangling', 'refs/heads/missing']);
    try {
      expect(await showRef(repo, { patterns: ['dangling'] })).toEqual([]);
      expect((await showRef(repo, { branches: true })).map((entry) => entry.name)).toEqual([
        'refs/heads/domain',
        'refs/heads/main',
      ]);
    } finally {
      await run(['symbolic-ref', '--delete', 'refs/heads/dangling']);
    }
  });

  it('keeps Unicode whitespace at the end of a ref name', async () => {
    const name = 'refs/heads/topic\u00a0';
    await run(['update-ref', name, 'HEAD']);
    await run(['tag', '-a', '-m', 'x', 'nbsp\u00a0', 'HEAD']);
    try {
      expect((await showRef(repo, { patterns: ['topic\u00a0'] })).map((r) => r.name)).toEqual([
        name,
      ]);
      const [tag] = await showRef(repo, { patterns: ['nbsp\u00a0'], dereference: true });
      expect(tag?.name).toBe('refs/tags/nbsp\u00a0');
      expect(tag?.peeled).toBeDefined();
    } finally {
      await run(['update-ref', '-d', name]);
      await run(['tag', '-d', 'nbsp\u00a0']);
    }
  });

  it('throws when a listed ref points at a missing object', async () => {
    const broken = (await initRepo(git, join(tempDir, 'broken'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    const commit = await raw(broken, ['commit', '--allow-empty', '-m', 'one']);
    expect(commit.exitCode).toBe(0);
    await writeFile(join(broken.workdir, '.git/refs/heads/bad'), `${'1'.repeat(40)}\n`);
    // Whatever the version, a broken ref that is the only match is an error, not "no match".
    await expect(showRef(broken, { patterns: ['bad'] })).rejects.toBeInstanceOf(GitError);
    // A broken ref the options leave out is not an error, also when nothing matches.
    expect(await showRef(broken, { tags: true })).toEqual([]);
    expect(await showRef(broken, { patterns: ['missing'] })).toEqual([]);
    expect(await showRef(broken, { patterns: ['ad'] })).toEqual([]);
    // Also when other refs are listed (older Git then exits 0).
    await expect(showRef(broken, { branches: true })).rejects.toBeInstanceOf(GitError);
  });

  it('reads broken ref names that hold Unicode line separators', async () => {
    const odd = (await initRepo(git, join(tempDir, 'odd'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    const commit = await raw(odd, ['commit', '--allow-empty', '-m', 'one']);
    expect(commit.exitCode).toBe(0);
    await writeFile(join(odd.workdir, '.git/refs/heads/t\u2028x'), `${'1'.repeat(40)}\n`);
    await writeFile(join(odd.workdir, '.git/refs/heads/t\u2029x'), `${'1'.repeat(40)}\n`);
    expect(await showRef(odd, { tags: true })).toEqual([]);
    await expect(showRef(odd, { patterns: ['t\u2028x'] })).rejects.toBeInstanceOf(GitError);
    await expect(showRef(odd, { patterns: ['t\u2029x'] })).rejects.toBeInstanceOf(GitError);
  });

  it('a stale alternates entry does not turn the listed refs into an error', async () => {
    const stale = (await initRepo(git, join(tempDir, 'stale'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    const commit = await raw(stale, ['commit', '--allow-empty', '-m', 'one']);
    expect(commit.exitCode).toBe(0);
    await writeFile(
      join(stale.workdir, '.git', 'objects', 'info', 'alternates'),
      `${join(tempDir, 'gone', 'objects')}\n`,
    );
    expect((await showRef(stale)).map((entry) => entry.name)).toEqual(['refs/heads/main']);
    expect(await showRef(stale, { tags: true })).toEqual([]);
    expect(await showRef(stale, { patterns: ['missing'] })).toEqual([]);
  });
});
