/**
 * Command functions run against the state a repository registers, so they and the class methods
 * that delegate to them share one runner, context and LFS mode.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { Git } from '../core/git.js';
import type { WorktreeRepo } from '../core/repo.js';
import { type AuditEvent, GitArgumentError } from '../core/types.js';
import { createGit } from '../impl/git-impl.js';
import { gitStateOf, repoStateOf } from '../internal/repo-state.js';
import { add } from './add.js';
import { branchCreate, branchCurrent, branchList } from './branch.js';
import { commit } from './commit.js';
import { diff, hasDiff } from './diff.js';
import { version } from './git/version.js';
import { log } from './log.js';
import { remoteAdd, remoteList } from './remote.js';
import { revParse } from './rev-parse.js';
import { status } from './status.js';

describe('command functions', () => {
  let tempDir: string;
  let repo: WorktreeRepo;
  let git: Git;
  // The developer's global and system Git settings (e.g. status.showUntrackedFiles) must not
  // change what these tests observe.
  let env: Record<string, string>;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-functions-'));
    env = {
      GIT_CONFIG_GLOBAL: join(tempDir, 'empty-global-config'),
      GIT_CONFIG_NOSYSTEM: '1',
    };
    await writeFile(env.GIT_CONFIG_GLOBAL, '');
    git = await createGit({
      adapters: createNodeAdapters(),
      env,
      useLegacyVersion: process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true',
    });
    repo = await git.init(join(tempDir, 'repo'), { initialBranch: 'main' });
    await repo.raw(['config', 'user.email', 'test@example.com']);
    await repo.raw(['config', 'user.name', 'Test User']);
  });

  /** Make sure the shared repository has a commit to branch from, whichever test runs first. */
  async function ensureCommit(): Promise<void> {
    if ((await repo.raw(['rev-parse', '--verify', '--quiet', 'HEAD'])).exitCode === 0) {
      return;
    }
    await writeFile(join(repo.workdir, 'seed.txt'), 'seed\n');
    await repo.raw(['add', 'seed.txt']);
    await repo.raw(['commit', '-m', 'seed']);
  }

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('runs on a repository that type-git opened', async () => {
    await writeFile(join(repo.workdir, 'a.txt'), 'a\n');
    expect((await status(repo)).entries).toEqual([{ path: 'a.txt', index: '?', workdir: '?' }]);
    await add(repo, 'a.txt');
    expect(await hasDiff(repo, undefined, { staged: true })).toBe(true);
    expect(await diff(repo, undefined, { staged: true, nameOnly: true })).toEqual(['a.txt']);
    const result = await commit(repo, { message: 'first' });
    expect((await log(repo)).map((c) => c.hash)).toEqual([result.hash]);
    await branchCreate(repo, 'topic');
    expect(await branchCurrent(repo)).toBe('main');
    expect((await branchList(repo)).map((b) => b.name).sort()).toEqual(['main', 'topic']);
  });

  it('agrees with the class methods that delegate to it', async () => {
    expect(await repo.status()).toEqual(await status(repo));
    expect(await repo.branch.list()).toEqual(await branchList(repo));
  });

  it('follows setLfsMode through the shared state', () => {
    repo.setLfsMode('disabled');
    expect(repoStateOf(repo).lfsMode).toBe('disabled');
    repo.setLfsMode('enabled');
    expect(repoStateOf(repo).lfsMode).toBe('enabled');
  });

  it('refuses a value that only looks like a repository', async () => {
    const fake = { kind: 'worktree', workdir: repo.workdir } as const;
    await expect(status(fake)).rejects.toThrow(GitArgumentError);
    expect(() => repoStateOf(fake)).toThrow(/opened by type-git/);
  });

  it('registers state on every repository type-git creates', async () => {
    await ensureCommit();
    const bare = await git.init(join(tempDir, 'registered.git'), { bare: true });
    expect(repoStateOf(bare).context).toEqual({ type: 'bare', gitDir: bare.gitDir });
    const cloned = await git.clone(repo.workdir, join(tempDir, 'clone'), {});
    expect(repoStateOf(cloned).context).toEqual({ type: 'worktree', workdir: cloned.workdir });
    const reopened = await git.openRaw(bare.gitDir);
    expect(repoStateOf(reopened).context.type).toBe('bare');

    repo.setLfsMode({ skipSmudge: true });
    const linked = await repo.worktree.add(join(tempDir, 'linked'), { branch: 'linked' });
    expect(repoStateOf(linked).lfsMode).toEqual({ skipSmudge: true });
    const moved = await repo.worktree.move(linked.workdir, join(tempDir, 'moved'));
    expect(repoStateOf(moved).lfsMode).toEqual({ skipSmudge: true });
    repo.setLfsMode('enabled');
  });

  it('runs the shared commands on a bare repository', async () => {
    const created = await git.init(join(tempDir, 'shared.git'), { bare: true });
    const bare = await git.openBare(created.gitDir);
    await remoteAdd(bare, 'origin', repo.workdir);
    expect(await remoteList(bare)).toEqual([
      { name: 'origin', fetchUrl: repo.workdir, pushUrl: repo.workdir },
    ]);
    expect(await revParse(bare, { isBareRepository: true })).toBe(true);
    expect(await bare.remote.list()).toEqual(await remoteList(bare));
  });

  it('caches the Git version in the client state', async () => {
    const adapters = createNodeAdapters();
    const spawn = vi.spyOn(adapters.exec, 'spawn');
    const fresh = await createGit({ adapters, env, skipVersionCheck: true });
    const versionRuns = (): number =>
      spawn.mock.calls.filter(([options]) => options.argv.includes('--version')).length;
    expect(versionRuns()).toBe(0);
    const first = await version(fresh);
    expect(gitStateOf(fresh).cachedVersion).toBe(first);
    expect(await fresh.version()).toBe(first);
    expect(await version(fresh)).toBe(first);
    expect(versionRuns()).toBe(1);
  });

  it('keeps the repository path when an audit callback edits an event', async () => {
    const redact = (event: AuditEvent): void => {
      const context = event.context as { workdir?: string; gitDir?: string };
      if (context.workdir !== undefined) {
        context.workdir = '<redacted>';
      }
      if (context.gitDir !== undefined) {
        context.gitDir = '<redacted>';
      }
    };
    const audited = await createGit({
      adapters: createNodeAdapters(),
      env,
      skipVersionCheck: true,
      audit: { onAudit: redact },
    });
    const worktree = await audited.open(repo.workdir);
    await status(worktree);
    expect(repoStateOf(worktree).context).toEqual({ type: 'worktree', workdir: repo.workdir });
    expect((await status(worktree)).entries).toEqual((await status(repo)).entries);

    const created = await git.init(join(tempDir, 'audited.git'), { bare: true });
    const bare = await audited.openBare(created.gitDir);
    await remoteList(bare);
    expect(repoStateOf(bare).context).toEqual({ type: 'bare', gitDir: created.gitDir });
    expect(await revParse(bare, { isBareRepository: true })).toBe(true);
  });

  it('refuses a value that only looks like a Git client', async () => {
    await expect(version({})).rejects.toThrow(GitArgumentError);
  });
});
