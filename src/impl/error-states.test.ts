/**
 * `GitError.isUnresolvedConflict()`, `wouldOverwriteLocalChanges()`, `isNotRepository()` and
 * `isRevisionNotFound()`, against real Git: each test makes Git refuse the way a user's repository can and checks which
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

type Check = 'unresolved' | 'overwrite' | 'notRepository' | 'notFound' | 'none';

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
  expect(error.isRevisionNotFound(), why).toBe(check === 'notFound');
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

  it('recognizes a revision, branch or ref that does not exist', async () => {
    const missing = '1234567890abcdef1234567890abcdef12345678';
    const notFound = async (promise: Promise<unknown>): Promise<void> => {
      const error = await failure(promise);
      expectOnly(error, 'notFound');
      expect(error.category, error.context.stderr).toBe('unknown');
    };
    await notFound(tg.log(repo, { ref: 'nosuch' }));
    await notFound(tg.log(repo, { ref: 'main~10' }));
    await notFound(tg.log(repo, { ref: 'main..nosuch' }));
    await notFound(tg.log(repo, { ref: 'HEAD@{10}' }));
    await notFound(tg.show(repo, 'nosuch'));
    await notFound(tg.diff(repo, 'nosuch'));
    await notFound(tg.switch(repo, 'nosuch'));
    await notFound(tg.merge(repo, 'nosuch'));
    await notFound(tg.rebase(repo, { upstream: 'nosuch' }));
    await notFound(tg.rebase(repo, { upstream: 'side', onto: 'nosuch' }));
    await notFound(tg.reset(repo, 'nosuch'));
    await notFound(tg.branchCreate(repo, 'new', { startPoint: 'nosuch' }));
    await notFound(tg.branchDelete(repo, 'nosuch'));
    await notFound(tg.branchRename(repo, 'nosuch', 'other'));
    await notFound(tg.restore(repo, 'f', { source: 'nosuch' }));

    // A full object ID that is not in the repository: `bad object <id>` (its category is
    // 'corruption', as for an object that a ref names but that is gone).
    const unknownId = await failure(tg.show(repo, missing));
    expectOnly(unknownId, 'notFound');
    expect(unknownId.category).toBe('corruption');
    await notFound(tg.merge(repo, missing));
    await notFound(tg.reset(repo, missing, { mode: 'hard' }));

    // A remote ref that fetch cannot find, and a source that push cannot find.
    const remote = join(tempDir, 'remote.git');
    await tg.raw(git, ['init', '-q', '--bare', remote], { throwOnNonZero: true });
    await tg.raw(repo, ['remote', 'add', 'origin', remote], { throwOnNonZero: true });
    await tg.push(repo, { remote: 'origin', refspec: 'main' });
    await notFound(tg.fetch(repo, { remote: 'origin', refspec: 'nosuch' }));
    await notFound(tg.push(repo, { remote: 'origin', refspec: 'nosuch' }));
    await notFound(tg.push(repo, { remote: 'origin', refspec: ':nosuch' }));

    // A path that the revision does not contain, a pathspec that matches no file, a remote that
    // does not exist, and a branch without an upstream are other failures.
    expectOnly(await failure(tg.show(repo, 'HEAD:nofile')), 'none');
    // show passes `--`, after which Git words both a missing revision and a missing path of
    // `<rev>:<path>` as `bad revision '<rev>:<path>'`.
    expectOnly(await failure(tg.show(repo, 'nosuch:f')), 'none');
    expectOnly(await failure(tg.restore(repo, 'nofile')), 'none');
    expectOnly(await failure(tg.fetch(repo, { remote: 'nosuchremote' })), 'none');
    expectOnly(await failure(tg.log(repo, { ref: 'main@{upstream}' })), 'none');
    expectOnly(await failure(tg.stashApply(repo)), 'none');
  });

  it('keeps an object that a ref names but that is gone apart', async () => {
    // Remove the loose object of the commit `side` names.
    const id = (await tg.raw(repo, ['rev-parse', 'side'], { throwOnNonZero: true })).stdout.trim();
    await rm(join(repo.workdir, '.git', 'objects', id.slice(0, 2), id.slice(2)));
    const named = await failure(tg.log(repo, { ref: 'side' }));
    expect(named.category, named.context.stderr).toBe('corruption');
    expectOnly(named, 'none');
    // An empty object file.
    await writeFile(join(repo.workdir, '.git', 'objects', id.slice(0, 2), id.slice(2)), '');
    const empty = await failure(tg.branchCreate(repo, 'new', { startPoint: id }));
    expect(empty.category, empty.context.stderr).toBe('corruption');
    expectOnly(empty, 'none');
  });

  it('names why a pull cannot merge, not the ref lines its fetch printed first', async () => {
    // A remote with new branches and no upstream for main: Git fetches, prints the ref lines,
    // then says there is no tracking information.
    await tg.raw(repo, ['remote', 'add', 'self', repo.workdir], { throwOnNonZero: true });
    const error = await failure(tg.pull(repo, { remote: 'self' }));
    expect(error.context.stderr).toMatch(/^From /);
    expect(error.message).toMatch(/^You asked to pull from the remote|^There is no tracking/);
  });

  it('names the rejected ref of a fetch that would not force it', async () => {
    // A remote-tracking ref that the remote rewound: without + in the refspec Git refuses it.
    await tg.raw(repo, ['remote', 'add', 'self', repo.workdir], { throwOnNonZero: true });
    await tg.fetch(repo, { remote: 'self', refspec: 'refs/heads/side:refs/remotes/self/side' });
    await tg.raw(repo, ['branch', '-f', 'side', 'side~1'], { throwOnNonZero: true });
    const error = await failure(
      tg.fetch(repo, { remote: 'self', refspec: 'refs/heads/side:refs/remotes/self/side' }),
    );
    expect(error.message).toMatch(/^! \[rejected\] .*\(non-fast-forward\)$/);
  });
});
