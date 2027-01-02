/**
 * Command functions run against the state a repository handle registers: its runner, execution
 * context and LFS mode.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { type AuditEvent, GitArgumentError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { add } from './add.js';
import { branchCreate, branchCurrent, branchList } from './branch.js';
import { commit } from './commit.js';
import { diff, hasDiff } from './diff.js';
import { fetch } from './fetch.js';
import { version } from './git/version.js';
import { log } from './log.js';
import { remoteAdd, remoteList } from './remote.js';
import { revParse } from './rev-parse.js';
import { status } from './status.js';

describe('command functions', () => {
  let tempDir: string;
  let repo: WorktreeRepo;
  let git: GitContext;
  // The developer's global and system Git settings (e.g. status.showUntrackedFiles) must not
  // change what these tests observe.
  let env: Record<string, string>;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-functions-'));
    const globalConfig = join(tempDir, 'empty-global-config');
    env = { GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(globalConfig, '');
    git = { runtime: createNodeAdapters(), env };
    repo = await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' });
    await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
    await tg.raw(repo, ['config', 'user.name', 'Test User']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  /** Make sure the shared repository has a commit to branch from, whichever test runs first. */
  async function ensureCommit(): Promise<void> {
    if ((await tg.raw(repo, ['rev-parse', '--verify', '--quiet', 'HEAD'])).exitCode === 0) {
      return;
    }
    await writeFile(join(repo.workdir, 'seed.txt'), 'seed\n');
    await tg.raw(repo, ['add', 'seed.txt']);
    await tg.raw(repo, ['commit', '-m', 'seed']);
  }

  it('runs on a repository that type-git opened', async () => {
    await writeFile(join(repo.workdir, 'a.txt'), 'a\n');
    expect((await status(repo)).entries).toEqual([{ path: 'a.txt', index: '?', workdir: '?' }]);
    await add(repo, 'a.txt');
    expect(await hasDiff(repo, undefined, { staged: true })).toBe(true);
    expect(await diff(repo, undefined, { staged: true, nameOnly: true })).toEqual(['a.txt']);
    const result = await commit(repo, { message: 'first' });
    expect(result.raw).toContain('first');
    expect((await log(repo)).map((c) => c.subject)).toEqual(['first']);
    await branchCreate(repo, 'topic');
    expect(await branchCurrent(repo)).toBe('main');
    expect((await branchList(repo)).map((b) => b.name).sort()).toEqual(['main', 'topic']);
  });

  it('passes on the refusal of a Git without --initial-branch, with one process', async () => {
    const runtime = createNodeAdapters();
    const argvs: string[][] = [];
    runtime.exec.spawn = async (options) => {
      argvs.push(options.argv);
      // Git before 2.28, in a translated locale.
      return {
        stdout: '',
        stderr: "Fehler: unbekannte Option `initial-branch'\nusage: git init\n",
        exitCode: 129,
        aborted: false,
      };
    };
    const path = join(tempDir, 'old-git');
    await expect(tg.init({ runtime }, path, { initialBranch: 'trunk' })).rejects.toMatchObject({
      kind: 'NonZeroExit',
      // The message names what does the same on such a Git.
      message: expect.stringContaining(
        "Git before 2.28 has no --initial-branch: call init without initialBranch, then symbolicRef(repo, 'HEAD', 'refs/heads/<branch>')",
      ),
      context: { exitCode: 129 },
    });
    expect(argvs.map((argv) => argv.slice(1).filter((arg) => arg !== path))).toEqual([
      ['init', '--initial-branch', 'trunk'],
    ]);
  });

  it('names the replacement whatever quotes the locale puts around the option', async () => {
    const hint = 'Git before 2.28 has no --initial-branch: call init without initialBranch';
    const refusal = async (stderr: string) => {
      const runtime = createNodeAdapters();
      runtime.exec.spawn = async () => ({ stdout: '', stderr, exitCode: 129, aborted: false });
      const error: unknown = await tg
        .init({ runtime }, join(tempDir, 'quotes'), { initialBranch: 'trunk' })
        .then(
          () => undefined,
          (failure: unknown) => failure,
        );
      expect(error).toBeInstanceOf(Error);
      return error as Error;
    };
    // Git 2.27's French translation uses guillemets.
    expect(
      (await refusal('erreur : option inconnue « initial-branch »\nusage: git init\n')).message,
    ).toContain(hint);
    // A later Git refusing another option lists --initial-branch only in its usage.
    const other = await refusal(
      "error: unknown option `other'\nusage: git init\n    -b, --initial-branch <name>\n",
    );
    expect(other.message).not.toContain(hint);
  });

  it('follows setLfsMode through the shared state', () => {
    tg.setLfsMode(repo, 'disabled');
    expect(repoStateOf(repo).lfsMode).toBe('disabled');
    tg.setLfsMode(repo, 'enabled');
    expect(repoStateOf(repo).lfsMode).toBe('enabled');
  });

  it('refuses a value that only looks like a repository', async () => {
    const fake = { kind: 'worktree', workdir: repo.workdir } as unknown as WorktreeRepo;
    await expect(status(fake)).rejects.toThrow(GitArgumentError);
    expect(() => repoStateOf(fake)).toThrow(/created by type-git/);
  });

  it('refuses copies and objects that inherit a handle', async () => {
    const bare = await initRepo(git, join(tempDir, 'inherited.git'), { bare: true });
    for (const handle of [repo, bare] as const) {
      const inherited = Object.create(handle) as typeof handle;
      expect(() => repoStateOf(inherited)).toThrow(/created by type-git/);
      expect(() => repoStateOf({ ...handle })).toThrow(/created by type-git/);
    }
    await expect(status(Object.create(repo) as WorktreeRepo)).rejects.toThrow(GitArgumentError);
  });

  it('registers state on every repository type-git creates', async () => {
    await ensureCommit();
    const bare = await initRepo(git, join(tempDir, 'registered.git'), { bare: true });
    expect(repoStateOf(bare).context).toEqual({ type: 'bare', gitDir: bare.gitDir });
    const cloned = await tg.clone(git, repo.workdir, join(tempDir, 'clone'), {});
    expect(repoStateOf(cloned).context).toEqual({ type: 'worktree', workdir: cloned.workdir });
    const reopened = await tg.openAnyRepo(git, bare.gitDir);
    expect(repoStateOf(reopened).context.type).toBe('bare');

    tg.setLfsMode(repo, { skipSmudge: true });
    const linked = await tg.worktreeAdd(repo, join(tempDir, 'linked'), { branch: 'linked' });
    expect(repoStateOf(linked).lfsMode).toEqual({ skipSmudge: true });
    const moved = await tg.worktreeMove(repo, linked.workdir, join(tempDir, 'moved'));
    expect(repoStateOf(moved).lfsMode).toEqual({ skipSmudge: true });
    tg.setLfsMode(repo, 'enabled');
  });

  it('runs the shared commands on a bare repository', async () => {
    const created = await initRepo(git, join(tempDir, 'shared.git'), { bare: true });
    const bare = await tg.openBareRepo(git, created.gitDir);
    await remoteAdd(bare, 'origin', repo.workdir);
    expect(await remoteList(bare)).toEqual([
      { name: 'origin', fetchUrl: repo.workdir, pushUrl: repo.workdir, pushUrls: [repo.workdir] },
    ]);
    expect(await revParse(bare, { isBareRepository: true })).toBe(true);
  });

  it('runs version on a plain context without caching it', async () => {
    const first = await version(git);
    expect(await tg.version({ ...git })).toBe(first);
    expect(Object.keys(git)).not.toContain('cachedVersion');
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
    const audited: GitContext = { ...git, audit: { onAudit: redact } };
    const worktree = await tg.openRepo(audited, repo.workdir);
    await status(worktree);
    expect(repoStateOf(worktree).context).toEqual({ type: 'worktree', workdir: repo.workdir });
    expect((await status(worktree)).entries).toEqual((await status(repo)).entries);

    const created = await initRepo(git, join(tempDir, 'audited.git'), { bare: true });
    const bare = await tg.openBareRepo(audited, created.gitDir);
    await remoteList(bare);
    expect(repoStateOf(bare).context).toEqual({ type: 'bare', gitDir: created.gitDir });
    expect(await revParse(bare, { isBareRepository: true })).toBe(true);
  });

  it('refuses a value that only looks like a Git client', async () => {
    await expect(version({} as never)).rejects.toThrow(GitArgumentError);
    await expect(version({} as never)).rejects.toThrow(/runtime has exec and fs adapters/);
  });

  it('names the expected target when a context and a handle are swapped', async () => {
    await expect(status(git as never)).rejects.toThrow(
      /Expected a worktree handle but got a GitContext; open the repository first/,
    );
    await expect(fetch(git as never)).rejects.toThrow(
      /Expected a repository handle but got a GitContext; open the repository first/,
    );
    await expect(version(repo as never)).rejects.toThrow(
      /Expected a GitContext but got a repository handle/,
    );
    await expect(tg.clone(repo as never, repo.workdir, join(tempDir, 'swapped'))).rejects.toThrow(
      /Expected a GitContext but got a repository handle/,
    );
  });

  it('names both targets in the functions that take a context or a handle', async () => {
    const both =
      /Expected a GitContext \(an object with a runtime, see createContext\(\)\) or a repository handle created by type-git \(openRepo, openBareRepo, openAnyRepo, clone, init or worktreeAdd\)/;
    const fake = { kind: 'worktree', workdir: repo.workdir } as unknown as WorktreeRepo;
    await expect(tg.raw(fake, ['--version'])).rejects.toThrow(both);
    await expect(tg.lsRemote(fake, 'origin')).rejects.toThrow(both);
  });

  it('names only worktree factories in the functions that take a worktree handle', async () => {
    const fake = { kind: 'worktree', workdir: repo.workdir } as unknown as WorktreeRepo;
    const worktreeOnly =
      'Expected a worktree handle created by type-git (openRepo, openAnyRepo, clone, init or ' +
      'worktreeAdd)';
    await expect(status(fake)).rejects.toThrow(worktreeOnly);
    await expect(tg.add(fake, 'file.txt')).rejects.toThrow(worktreeOnly);
    await expect(tg.lfsPull(fake)).rejects.toThrow(worktreeOnly);
    // fetch also runs in a bare repository, so its error keeps naming openBareRepo.
    await expect(fetch(fake)).rejects.toThrow(
      'Expected a repository handle created by type-git (openRepo, openBareRepo, openAnyRepo, ' +
        'clone, init or worktreeAdd)',
    );
  });

  it('names only worktree handles for lfsVersion, which takes no bare repository', async () => {
    const fake = { kind: 'worktree', workdir: repo.workdir } as unknown as WorktreeRepo;
    await expect(tg.lfsVersion(fake)).rejects.toThrow(
      'Expected a GitContext (an object with a runtime, see createContext()) or a worktree ' +
        'handle created by type-git (openRepo, openAnyRepo, clone, init or worktreeAdd)',
    );
  });

  it.each([
    ['null', null],
    ['a string', 'ctx'],
    ['a spread copy of a handle', () => ({ ...repo })],
    ['an object without exec', { runtime: { fs: {} } }],
    ['an object without fs', { runtime: { exec: { spawn: () => undefined }, fs: null } }],
  ])('refuses %s as a context', async (_label, value) => {
    const target = typeof value === 'function' ? value() : value;
    await expect(version(target as never)).rejects.toThrow(
      'Expected a GitContext: an object whose runtime has exec and fs adapters',
    );
  });
});
