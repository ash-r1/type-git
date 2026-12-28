/**
 * `GitError.isUnresolvedConflict()`, `wouldOverwriteLocalChanges()` and `isNotRepository()`,
 * against real Git: each test makes Git refuse the way a user's repository can and checks which
 * of the checks recognize the error.
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitError } from '../core/types.js';

const IDENTITY: Record<string, string> = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};

type Check = 'unresolved' | 'overwrite' | 'notRepository' | 'none';

async function failure(promise: Promise<unknown>): Promise<GitError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(GitError);
  return error as GitError;
}

/** Exactly the named check recognizes `error`. */
function expectOnly(error: GitError, check: Check): void {
  const why = error.context.stderr;
  expect(error.isUnresolvedConflict(), why).toBe(check === 'unresolved');
  expect(error.wouldOverwriteLocalChanges(), why).toBe(check === 'overwrite');
  expect(error.isNotRepository(), why).toBe(check === 'notRepository');
  expect(error.isLockConflict(), why).toBe(false);
}

describe('GitError refusal checks', () => {
  let git: GitContext;
  let tempDir: string;
  let repo: WorktreeRepo;

  beforeAll(() => {
    git = { runtime: createNodeAdapters(), env: IDENTITY };
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-error-states-'));
    repo = (await tg.init(git, join(tempDir, 'work'))) as WorktreeRepo;
    await tg.raw(repo, ['symbolic-ref', 'HEAD', 'refs/heads/main'], { throwOnNonZero: true });
    await writeFile(join(repo.workdir, 'f'), 'base\n');
    await tg.add(repo, 'f');
    await tg.commit(repo, { message: 'base' });
    // `side` changes f and adds g; `main` changes f.
    await tg.raw(repo, ['switch', '-q', '-c', 'side'], { throwOnNonZero: true });
    await writeFile(join(repo.workdir, 'f'), 'side\n');
    await writeFile(join(repo.workdir, 'g'), 'side\n');
    await tg.add(repo, ['f', 'g']);
    await tg.commit(repo, { message: 'side' });
    await tg.raw(repo, ['switch', '-q', 'main'], { throwOnNonZero: true });
    await writeFile(join(repo.workdir, 'f'), 'main\n');
    await tg.add(repo, 'f');
    await tg.commit(repo, { message: 'main' });
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('recognizes commands refused over unmerged paths', async () => {
    expect((await tg.raw(repo, ['merge', 'side'])).exitCode).toBe(1);
    expectOnly(await failure(tg.commit(repo, { message: 'resolved?' })), 'unresolved');
    expectOnly(await failure(tg.merge(repo, 'side')), 'unresolved');
    expectOnly(await failure(tg.pull(repo, { remote: '.', refspec: 'side' })), 'unresolved');
    expectOnly(await failure(tg.cherryPick(repo, 'side')), 'unresolved');
    expectOnly(await failure(tg.revert(repo, 'HEAD')), 'unresolved');
    // checkout's own wording, `error: you need to resolve your current index first`.
    const checkout = await failure(tg.raw(repo, ['checkout', 'side'], { throwOnNonZero: true }));
    expectOnly(checkout, 'unresolved');
    expect(checkout.category).toBe('conflict');
    // A merge in progress: `fatal: cannot switch branch while merging`.
    expectOnly(await failure(tg.switch(repo, 'side')), 'none');
  });

  it('keeps a command that stops on its own conflict apart', async () => {
    const error = await failure(tg.cherryPick(repo, 'side'));
    expect(error.category).toBe('conflict');
    expectOnly(error, 'none');
  });

  it('recognizes commands refused over local changes', async () => {
    await writeFile(join(repo.workdir, 'f'), 'local\n');
    expectOnly(await failure(tg.switch(repo, 'side')), 'overwrite');
    expectOnly(await failure(tg.merge(repo, 'side')), 'overwrite');
    expectOnly(await failure(tg.cherryPick(repo, 'side')), 'overwrite');
    // read-tree's per-entry wording: `error: Entry 'f' not uptodate. Cannot merge.`
    expectOnly(await failure(tg.reset(repo, 'side', { mode: 'merge' })), 'overwrite');
    // A staged change in the way: merge's own check before the strategy runs (printed without
    // `error: ` by Git 2.34 to 2.37).
    await tg.add(repo, 'f');
    expectOnly(await failure(tg.merge(repo, 'side')), 'overwrite');
    await tg.raw(repo, ['reset', '-q'], { throwOnNonZero: true });
    // rebase refuses any unstaged change without checking what it would overwrite.
    expectOnly(await failure(tg.rebase(repo, { upstream: 'side' })), 'none');
    await tg.raw(repo, ['checkout', '--', 'f'], { throwOnNonZero: true });

    // An untracked file in the way.
    await writeFile(join(repo.workdir, 'g'), 'untracked\n');
    expectOnly(await failure(tg.switch(repo, 'side')), 'overwrite');
    expectOnly(await failure(tg.merge(repo, 'side')), 'overwrite');
  });

  it('recognizes a directory outside any repository', async () => {
    const outside = join(tempDir, 'outside');
    await mkdir(outside);
    // Keep discovery from finding a repository above the temporary directory.
    const isolated: GitContext = { ...git, env: { ...IDENTITY, GIT_CEILING_DIRECTORIES: tempDir } };
    const error = await failure(tg.openRepo(isolated, outside));
    expectOnly(error, 'notRepository');
    expect(error.category).toBe('unknown');
    // A GIT_DIR that names no repository: `fatal: not a git repository: '<dir>'`.
    const gitDir = await failure(
      tg.raw(repo, ['status'], { env: { GIT_DIR: outside }, throwOnNonZero: true }),
    );
    expectOnly(gitDir, 'notRepository');
    // A missing directory is reported by openRepo without Git's message.
    expectOnly(await failure(tg.openRepo(isolated, join(tempDir, 'missing'))), 'none');
  });
});
