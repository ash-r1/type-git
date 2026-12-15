/**
 * The context-level entry points of the function API, and the classes running on them while both
 * APIs exist.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createContext, createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { type AuditEvent, GitArgumentError, GitError } from '../core/types.js';
import { createGit } from '../impl/git-impl.js';
import { command } from '../strict/index.js';

describe('context-level functions', () => {
  let tempDir: string;
  let env: Record<string, string>;
  let ctx: GitContext;
  let repo: WorktreeRepo;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-context-'));
    env = {
      GIT_CONFIG_GLOBAL: join(tempDir, 'empty-global-config'),
      GIT_CONFIG_NOSYSTEM: '1',
    };
    await writeFile(env.GIT_CONFIG_GLOBAL, '');
    ctx = createContext({ env });
    repo = await tg.init(ctx, join(tempDir, 'repo'), { initialBranch: 'main' });
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('builds a plain context without spawning anything', () => {
    const built = createContext({ env: { A: '1' }, windowsHide: false });
    expect(built.env).toEqual({ A: '1' });
    expect('windowsHide' in built).toBe(false);
    expect(typeof built.runtime.exec.spawn).toBe('function');
    expect(createContext().runtime).toBe(tg.node);
  });

  it('runs command() with a context outside any repository and with a repository inside it', async () => {
    const outside = await command(ctx, 'version', []);
    expect(outside.exitCode).toBe(0);
    expect(outside.stdout).toMatch(/^git version /);
    const inside = await command(repo, 'rev-parse', [['--show-toplevel']]);
    expect(inside.exitCode).toBe(0);
    expect(inside.stdout.trim().length).toBeGreaterThan(0);
  });

  it('refuses a command() target that type-git did not create', async () => {
    const fake = { kind: 'worktree', workdir: repo.workdir } as unknown as WorktreeRepo;
    await expect(command(fake, 'rev-parse', [['--git-dir']])).rejects.toThrow(GitArgumentError);
  });

  it('runs raw() with a context and with a repository', async () => {
    expect((await tg.raw(ctx, ['--version'])).stdout).toMatch(/^git version /);
    // Extra keys, even `kind`, do not turn a context into a repository.
    const tagged = { ...ctx, kind: 'worktree' } as GitContext;
    expect((await tg.raw(tagged, ['--version'])).stdout).toMatch(/^git version /);
    expect((await tg.raw(repo, ['rev-parse', '--is-inside-work-tree'])).stdout.trim()).toBe('true');
  });

  it('checks the Git version only when asked', async () => {
    // The legacy job runs Git 2.25, below the default minimum, so check against older versions.
    expect(await tg.checkVersion(ctx, { legacy: true })).toMatch(/^\d+\.\d+/);
    expect(await tg.checkVersion(ctx, { minimum: '2.20' })).toMatch(/^\d+\.\d+/);
    await expect(tg.checkVersion(ctx, { minimum: '99.0' })).rejects.toMatchObject({
      kind: 'UnsupportedGitVersion',
    });
    await expect(tg.checkVersion(ctx, { minimum: 'x' })).rejects.toThrow(GitArgumentError);
  });

  it('refuses a value without a runtime where a context is required', async () => {
    await expect(tg.version({} as GitContext)).rejects.toThrow(GitArgumentError);
  });
});

describe('classes on the function API', () => {
  let tempDir: string;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-classes-'));
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('returns repositories that work with both APIs', async () => {
    const git = await createGit({ adapters: createNodeAdapters(), skipVersionCheck: true });
    const repo = await git.init(join(tempDir, 'both'), { initialBranch: 'main' });
    expect(typeof repo.status).toBe('function');
    expect((await repo.status()).branch?.head).toEqual((await tg.status(repo)).branch?.head);
  });

  it('reuses the version the client read for an untrusted open', async () => {
    const argvs: string[][] = [];
    const git = await createGit({
      adapters: createNodeAdapters(),
      skipVersionCheck: true,
      audit: { onAudit: (event: AuditEvent) => event.type === 'start' && argvs.push(event.argv) },
    });
    const work = join(tempDir, 'untrusted');
    await git.init(work);
    const found = await git.version();
    argvs.length = 0;
    try {
      await git.open(work, { untrusted: true });
    } catch (error) {
      // Git older than the untrusted mode's minimum refuses with UnsupportedGitVersion.
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).kind).toBe('UnsupportedGitVersion');
      expect((error as GitError).message).toContain(found);
    }
    expect(argvs.filter((argv) => argv[1] === '--version')).toEqual([]);
  });
});
