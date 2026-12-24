/**
 * Tests that an object-form LFS mode (`{ skipSmudge }` / `{ skipDownload }`)
 * injects `GIT_LFS_SKIP_SMUDGE=1` into the environment of working-tree-populating
 * operations so Git leaves LFS pointer files in place instead of downloading them.
 *
 * Uses mock adapters so the spawned environment can be inspected directly.
 */

import { describe, expect, it, type Mock, vi } from 'vitest';
import * as tg from '../../test/support/api.js';
import type { RuntimeAdapters } from '../core/adapters.js';
import type { WorktreeRepo } from '../core/repo.js';
import type { LfsMode } from '../core/types.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

function createMockAdapters(): RuntimeAdapters {
  return {
    exec: {
      getCapabilities: () => ({
        canSpawnProcess: true,
        canReadEnv: true,
        canWriteTemp: true,
        supportsAbortSignal: true,
        supportsKillSignal: true,
        runtime: 'node' as const,
      }),
      // Exit 0 for everything; merge etc. follow their success path.
      spawn: vi.fn().mockResolvedValue({ stdout: '', stderr: '', exitCode: 0, aborted: false }),
    },
    fs: {
      createTempFile: vi.fn().mockResolvedValue('/tmp/type-git-lfs-123/temp'),
      tail: vi.fn().mockResolvedValue(undefined),
      deleteFile: vi.fn().mockResolvedValue(undefined),
      deleteDirectory: vi.fn().mockResolvedValue(undefined),
      exists: vi.fn().mockResolvedValue(true),
      writeFile: vi.fn().mockResolvedValue(undefined),
    },
  };
}

// Find the environment of the spawn call whose argv contains the given subcommand.
function envForSubcommand(spawn: Mock, subcommand: string): Record<string, string> | undefined {
  const call = spawn.mock.calls.find((args) => {
    const opts = args[0] as { argv?: string[] };
    return Array.isArray(opts.argv) && opts.argv.includes(subcommand);
  });
  return (call?.[0] as { env?: Record<string, string> } | undefined)?.env;
}

function makeRepo(lfs?: LfsMode): { repo: WorktreeRepo; spawn: Mock } {
  const adapters = createMockAdapters();
  const repo = createWorktreeRepo(new CliRunner(adapters), '/repo', lfs);
  return { repo, spawn: adapters.exec.spawn as Mock };
}

// Each entry: subcommand token in argv + how to invoke it on the repo.
const SMUDGE_OPERATIONS: ReadonlyArray<{
  name: string;
  subcommand: string;
  run: (repo: WorktreeRepo) => Promise<unknown>;
}> = [
  { name: 'checkout', subcommand: 'checkout', run: (r) => tg.checkout(r, 'feature') },
  { name: 'switch', subcommand: 'switch', run: (r) => tg.switch(r, 'feature') },
  { name: 'reset', subcommand: 'reset', run: (r) => tg.reset(r, 'HEAD', { mode: 'hard' }) },
  { name: 'merge', subcommand: 'merge', run: (r) => tg.merge(r, 'feature') },
  { name: 'pull', subcommand: 'pull', run: (r) => tg.pull(r) },
  { name: 'rebase', subcommand: 'rebase', run: (r) => tg.rebase(r, { upstream: 'main' }) },
  { name: 'restore', subcommand: 'restore', run: (r) => tg.restore(r, ['file.txt']) },
];

describe('LFS skip-smudge mode', () => {
  describe('injects GIT_LFS_SKIP_SMUDGE=1 with { skipSmudge: true }', () => {
    for (const op of SMUDGE_OPERATIONS) {
      it(`${op.name} runs with GIT_LFS_SKIP_SMUDGE=1`, async () => {
        const { repo, spawn } = makeRepo({ skipSmudge: true });
        await op.run(repo);
        expect(envForSubcommand(spawn, op.subcommand)).toMatchObject({
          GIT_LFS_SKIP_SMUDGE: '1',
        });
      });
    }
  });

  it('also injects GIT_LFS_SKIP_SMUDGE=1 with { skipDownload: true }', async () => {
    const { repo, spawn } = makeRepo({ skipDownload: true });
    await tg.checkout(repo, 'feature');
    expect(envForSubcommand(spawn, 'checkout')).toMatchObject({ GIT_LFS_SKIP_SMUDGE: '1' });
  });

  it("does not set GIT_LFS_SKIP_SMUDGE for the 'enabled' mode", async () => {
    const { repo, spawn } = makeRepo('enabled');
    await tg.checkout(repo, 'feature');
    expect(envForSubcommand(spawn, 'checkout')?.GIT_LFS_SKIP_SMUDGE).toBeUndefined();
  });

  it("does not set GIT_LFS_SKIP_SMUDGE for the 'disabled' mode", async () => {
    const { repo, spawn } = makeRepo('disabled');
    await tg.checkout(repo, 'feature');
    expect(envForSubcommand(spawn, 'checkout')?.GIT_LFS_SKIP_SMUDGE).toBeUndefined();
  });

  it('does not set GIT_LFS_SKIP_SMUDGE for an empty object mode', async () => {
    const { repo, spawn } = makeRepo({});
    await tg.checkout(repo, 'feature');
    expect(envForSubcommand(spawn, 'checkout')?.GIT_LFS_SKIP_SMUDGE).toBeUndefined();
  });

  it('honors setLfsMode() changes at runtime', async () => {
    const { repo, spawn } = makeRepo('enabled');

    await tg.checkout(repo, 'a');
    expect(envForSubcommand(spawn, 'checkout')?.GIT_LFS_SKIP_SMUDGE).toBeUndefined();

    tg.setLfsMode(repo, { skipSmudge: true });
    spawn.mockClear();

    await tg.checkout(repo, 'b');
    expect(envForSubcommand(spawn, 'checkout')).toMatchObject({ GIT_LFS_SKIP_SMUDGE: '1' });
  });

  it('refuses a mode whose flags are not booleans, and keeps a copy of the mode', async () => {
    const { repo, spawn } = makeRepo('enabled');
    expect(() => tg.setLfsMode(repo, { skipSmudge: 'true' } as unknown as LfsMode)).toThrow(
      'setLfsMode: lfs.skipSmudge must be a boolean',
    );
    expect(() => tg.setLfsMode(repo, 'off' as unknown as LfsMode)).toThrow(
      "setLfsMode: lfs must be 'enabled', 'disabled' or an object",
    );

    const mode = { skipSmudge: true };
    tg.setLfsMode(repo, mode);
    mode.skipSmudge = false;
    await tg.checkout(repo, 'b');
    expect(envForSubcommand(spawn, 'checkout')).toMatchObject({ GIT_LFS_SKIP_SMUDGE: '1' });
  });

  it('does not inject GIT_LFS_SKIP_SMUDGE into non-smudge operations like status', async () => {
    const { repo, spawn } = makeRepo({ skipSmudge: true });
    await tg.status(repo);
    expect(envForSubcommand(spawn, 'status')?.GIT_LFS_SKIP_SMUDGE).toBeUndefined();
  });
});
