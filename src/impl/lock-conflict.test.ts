/**
 * `GitError.isLockConflict()`, against real Git.
 *
 * Each test leaves a lock file in place the way an aborted or crashed Git process can, runs a
 * command that needs it, and checks `isLockConflict()` and `isRetryable()` of the resulting
 * `GitError`. The messages come from Git's lockfile.c, config.c and the reftable backend.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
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

const VERSION_PATTERN = /(\d+)\.(\d+)/;
/** A lock error printed right after a progress update that ends with a bare `\r`. */
const AFTER_PROGRESS = /\r(error|fatal): Unable to create /;

function gitVersion(): [number, number] {
  const match = VERSION_PATTERN.exec(execFileSync('git', ['--version'], { encoding: 'utf8' }));
  return [Number(match?.[1]), Number(match?.[2])];
}

/** `git init --ref-format=reftable` exists from Git 2.45. */
const HAS_REFTABLE: boolean = ((major: number, minor: number): boolean =>
  major > 2 || (major === 2 && minor >= 45))(...gitVersion());

async function failure(promise: Promise<unknown>): Promise<GitError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(GitError);
  return error as GitError;
}

function expectLock(error: GitError, lockFile: string): void {
  expect(error.kind).toBe('NonZeroExit');
  expect(error.isLockConflict(), error.context.stderr).toBe(true);
  expect(error.isRetryable()).toBe(false);
  expect(error.needsAuthentication()).toBe(false);
  // A file lock is a `permission` error, whichever line and release report it.
  expect(error.category).toBe('permission');
  expect(error.context.stderr).toContain(lockFile);
}

describe('GitError.isLockConflict()', () => {
  let git: GitContext;
  let tempDir: string;
  let repo: WorktreeRepo;

  beforeAll(() => {
    git = { runtime: createNodeAdapters(), env: IDENTITY };
  });

  async function setUp(refFormat?: 'reftable'): Promise<void> {
    repo = (await tg.init(
      git,
      join(tempDir, 'work'),
      refFormat === undefined ? {} : { refFormat },
    )) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'a.txt'), 'a\n');
    await tg.add(repo, 'a.txt');
    await tg.commit(repo, { message: 'first' });
    await tg.raw(repo, ['branch', 'other'], { throwOnNonZero: true });
  }

  function gitPath(...parts: string[]): string {
    return join(repo.workdir, '.git', ...parts);
  }

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-lock-category-'));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('classifies a left-over index.lock in typed and raw calls', async () => {
    await setUp();
    await writeFile(gitPath('index.lock'), '');
    await writeFile(join(repo.workdir, 'a.txt'), 'b\n');

    expectLock(await failure(tg.add(repo, 'a.txt')), 'index.lock');
    expectLock(
      await failure(tg.raw(repo, ['checkout', '-q', 'other'], { throwOnNonZero: true })),
      'index.lock',
    );
  });

  it('classifies ref and packed-refs locks', async () => {
    await setUp();
    await writeFile(gitPath('HEAD.lock'), '');
    expectLock(
      await failure(tg.commit(repo, { message: 'second', allowEmpty: true })),
      'HEAD.lock',
    );
    await rm(gitPath('HEAD.lock'));

    await writeFile(gitPath('refs', 'heads', 'other.lock'), '');
    expectLock(
      await failure(
        tg.raw(repo, ['update-ref', 'refs/heads/other', 'HEAD'], { throwOnNonZero: true }),
      ),
      'other.lock',
    );
    // `error: cannot lock ref ...` before Git 2.44, `error: could not delete reference ...:
    // cannot lock ref ...` from it.
    expectLock(await failure(tg.branchDelete(repo, 'other', { force: true })), 'other.lock');
    // `fatal: cannot lock ref ...`.
    expectLock(await failure(tg.branchCreate(repo, 'other', { force: true })), 'other.lock');
    await rm(gitPath('refs', 'heads', 'other.lock'));

    await writeFile(gitPath('packed-refs.lock'), '');
    expectLock(
      await failure(tg.raw(repo, ['pack-refs', '--all'], { throwOnNonZero: true })),
      'packed-refs.lock',
    );
    // `error: could not delete reference ...: Unable to create ...` (exit code 1).
    expectLock(
      await failure(tg.raw(repo, ['branch', '-D', 'other'], { throwOnNonZero: true })),
      'packed-refs.lock',
    );
  });

  it('classifies a lock that rebase hits after a progress update', async () => {
    await setUp();
    // Real changes: before Git 2.26 an interactive rebase drops empty commits.
    for (const message of ['second', 'third', 'fourth']) {
      await writeFile(join(repo.workdir, `${message}.txt`), `${message}\n`);
      await tg.add(repo, `${message}.txt`);
      await tg.commit(repo, { message });
    }
    // The first pick runs, then `exec` leaves index.lock behind for the next one.
    const error = await failure(
      tg.raw(repo, ['rebase', '--force-rebase', '-x', 'touch .git/index.lock', 'HEAD~2'], {
        throwOnNonZero: true,
      }),
    );
    expect(error.context.stderr).toMatch(AFTER_PROGRESS);
    expectLock(error, 'index.lock');
  });

  it('classifies a config lock, whose message names the config file', async () => {
    await setUp();
    await writeFile(gitPath('config.lock'), '');
    const error = await failure(
      tg.raw(repo, ['config', 'type-git.test', 'value'], { throwOnNonZero: true }),
    );
    expectLock(error, 'config');
    expect(error.context.stderr).toContain('could not lock config file');
  });

  it.runIf(HAS_REFTABLE)('classifies a locked reftable stack', async () => {
    await setUp('reftable');
    await writeFile(gitPath('reftable', 'tables.list.lock'), '');
    const error = await failure(
      tg.raw(repo, ['update-ref', 'refs/heads/other', 'HEAD'], { throwOnNonZero: true }),
    );
    expect(error.isLockConflict(), error.context.stderr).toBe(true);
    expect(error.category).toBe('permission');
    expect(error.context.stderr).toContain('cannot lock references');
  });

  it('keeps other ref failures out of the lock category', async () => {
    await setUp();
    // `cannot lock ref 'refs/heads/other': is at <oid> but expected <oid>`.
    const error = await failure(
      tg.raw(
        repo,
        ['update-ref', 'refs/heads/other', 'HEAD', '0000000000000000000000000000000000000001'],
        { throwOnNonZero: true },
      ),
    );
    expect(error.isLockConflict(), error.context.stderr).toBe(false);
  });
});
