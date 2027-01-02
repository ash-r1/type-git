/**
 * `branchList()` with `patterns` against real Git: the patterns match the short name of local
 * and remote-tracking branches, as `git branch --list <pattern>...` does.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withoutRepositoryEnv } from '../../test/support/git-env.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { branchList } from './branch.js';

describe('branchList patterns', () => {
  let root: string;
  let repo: WorktreeRepo;

  const identity = {
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  const sh = (...args: string[]): string =>
    execFileSync('git', ['-C', repo.workdir, ...args], {
      encoding: 'utf8',
      env: {
        ...withoutRepositoryEnv(process.env),
        HOME: join(root, 'home'),
        GIT_CONFIG_NOSYSTEM: '1',
        ...identity,
      },
    }).trim();
  /** Branch names as `git branch --list` prints them for the same arguments. */
  const native = (...args: string[]): string[] =>
    sh('branch', '--format=%(refname:short)', ...args)
      .split('\n')
      .filter((line) => line !== '');
  const names = async (opts: Parameters<typeof branchList>[1]): Promise<string[]> =>
    (await branchList(repo, opts)).map((branch) => branch.name);

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-branch-patterns-'));
    repo = (await initRepo(
      { runtime: createNodeAdapters(), home: join(root, 'home'), env: identity },
      join(root, 'repo'),
      { initialBranch: 'main' },
    )) as WorktreeRepo;
    sh('commit', '-q', '--allow-empty', '-m', 'first');
    sh('branch', 'feat/x');
    sh('branch', 'feat/y');
    sh('branch', 'Fix/z');
    sh('update-ref', 'refs/remotes/origin/main', 'HEAD');
    sh('update-ref', 'refs/remotes/origin/feat/x', 'HEAD');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('lists only the matching branches', async () => {
    expect(await names({ patterns: 'feat/*' })).toEqual(['feat/x', 'feat/y']);
    expect(await names({ patterns: ['feat/x', 'main'] })).toEqual(['feat/x', 'main']);
    expect(await names({ patterns: ['feat/x', 'main'] })).toEqual(
      native('--list', 'feat/x', 'main'),
    );
    expect(await names({ patterns: [] })).toEqual(native('--list'));
  });

  it('matches remote-tracking branches by their short name', async () => {
    expect(await names({ remotes: true, patterns: 'origin/feat/*' })).toEqual(['origin/feat/x']);
    expect(await names({ all: true, patterns: '*/x' })).toEqual(native('--all', '--list', '*/x'));
  });

  it('matches case-insensitively with ignoreCase', async () => {
    expect(await names({ patterns: 'fix/*' })).toEqual([]);
    expect(await names({ patterns: 'fix/*', ignoreCase: true })).toEqual(['Fix/z']);
  });

  it('keeps a pattern that starts with a dash a pattern', async () => {
    expect(await names({ patterns: '-*' })).toEqual([]);
    // An empty pattern reaches Git, where it matches no branch.
    expect(await names({ patterns: '' })).toEqual([]);
  });
});
