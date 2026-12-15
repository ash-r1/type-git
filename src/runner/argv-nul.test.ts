/**
 * An argv word that holds NUL is refused with GitArgumentError before any process starts.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NodeExecAdapter } from '../adapters/node/exec.js';
import { NodeFsAdapter } from '../adapters/node/fs.js';
import type { ExecAdapter, SpawnOptions, StreamHandler } from '../core/adapters.js';
import type { Git } from '../core/git.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { createGit } from '../impl/git-impl.js';

describe('argv words with NUL', () => {
  const spawned: SpawnOptions[] = [];
  let dir: string;
  let git: Git;
  let repo: WorktreeRepo;
  let execAdapter: ExecAdapter;

  beforeAll(async () => {
    const inner = new NodeExecAdapter();
    const exec: ExecAdapter = {
      getCapabilities: () => inner.getCapabilities(),
      spawn: (options: SpawnOptions, handlers?: StreamHandler) => {
        spawned.push(options);
        return inner.spawn(options, handlers);
      },
    };
    execAdapter = exec;
    git = await createGit({
      adapters: { exec, fs: new NodeFsAdapter() },
      skipVersionCheck: true,
    });
    dir = await mkdtemp(join(tmpdir(), 'type-git-argv-nul-'));
    repo = await git.init(join(dir, 'repo'));
  });

  afterAll(async () => {
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  /** Expect `call` to throw GitArgumentError without spawning a process. */
  async function expectRefused(call: () => Promise<unknown>): Promise<void> {
    const before = spawned.length;
    await expect(call()).rejects.toBeInstanceOf(GitArgumentError);
    await expect(call()).rejects.toThrow(/must not contain a NUL character/);
    expect(spawned.length).toBe(before);
  }

  it('refuses a config key whose subsection holds NUL', async () => {
    await expectRefused(() => repo.config.setRaw('a.b\0c.d', 'x'));
    await expectRefused(() => repo.config.getRaw('a.b\0c.d'));
    await expectRefused(() => repo.config.unsetRaw('a.b\0c.d'));
    await expectRefused(() => git.config.getRaw('a.b\0c.d'));
  });

  it('refuses a config value that holds NUL', async () => {
    await expectRefused(() => repo.config.setRaw('a.b', 'x\0y'));
  });

  it('refuses NUL in operands of the convenience API', async () => {
    await expectRefused(() => repo.add(['a\0b']));
    await expectRefused(() => repo.diff(undefined, { paths: ['a\0b'] }));
  });

  it('refuses NUL in raw() argv', async () => {
    await expectRefused(() => repo.raw(['config', '--get', 'a.b\0c']));
    await expectRefused(() => git.raw(['ls-remote', 'a\0b']));
  });

  it('refuses NUL even when the signal has already fired', async () => {
    const controller = new AbortController();
    controller.abort();
    await expectRefused(() => repo.raw(['status', 'a\0b'], { signal: controller.signal }));
  });

  it('spawns the validated argv even when an audit callback edits the start event', async () => {
    const audited = await createGit({
      adapters: { exec: execAdapter, fs: new NodeFsAdapter() },
      skipVersionCheck: true,
      audit: {
        onAudit: (event) => {
          if (event.type === 'start') {
            event.argv.push('a\0b');
          }
        },
      },
    });
    const opened = await audited.open(repo.workdir);
    const before = spawned.length;
    const result = await opened.raw(['config', '--get', 'a.b-c']);
    expect(result.exitCode).toBe(1);
    expect(spawned.length).toBe(before + 1);
    expect(spawned.at(-1)?.argv.some((word) => word.includes('\0'))).toBe(false);
  });

  it('still spawns words without NUL', async () => {
    const before = spawned.length;
    const result = await repo.raw(['config', '--get', 'a.b-c']);
    expect(result.exitCode).toBe(1);
    expect(spawned.length).toBe(before + 1);
  });
});
