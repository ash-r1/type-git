/**
 * The context-level entry points of the function API.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createContext, node } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { command } from '../strict/index.js';

describe('context-level functions', () => {
  let tempDir: string;
  let env: Record<string, string>;
  let ctx: GitContext;
  let repo: WorktreeRepo;

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-context-'));
    const globalConfig = join(tempDir, 'empty-global-config');
    env = { GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(globalConfig, '');
    ctx = createContext({ env });
    repo = await initRepo(ctx, join(tempDir, 'repo'), { initialBranch: 'main' });
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('builds a plain context without spawning anything', () => {
    const built = createContext({ env: { A: '1' }, windowsHide: false });
    expect(built.env).toEqual({ A: '1' });
    expect('windowsHide' in built).toBe(false);
    expect(typeof built.runtime.exec.spawn).toBe('function');
    expect(createContext().runtime).toBe(node);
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
