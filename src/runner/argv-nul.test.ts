/**
 * An argv word that holds NUL is refused with GitArgumentError before any process starts.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { NodeExecAdapter } from '../adapters/node/exec.js';
import { NodeFsAdapter } from '../adapters/node/fs.js';
import type { ExecAdapter, SpawnOptions, StreamHandler } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';

describe('argv words with NUL', () => {
  const spawned: SpawnOptions[] = [];
  let dir: string;
  let git: GitContext;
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
    git = { runtime: { exec, fs: new NodeFsAdapter() } };
    dir = await mkdtemp(join(tmpdir(), 'type-git-argv-nul-'));
    repo = await tg.init(git, join(dir, 'repo'));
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
    await expectRefused(() => tg.configSetRaw(repo, 'a.b\0c.d', 'x'));
    await expectRefused(() => tg.configGetRaw(repo, 'a.b\0c.d'));
    await expectRefused(() => tg.configUnsetRaw(repo, 'a.b\0c.d'));
    await expectRefused(() => tg.globalConfigGetRaw(git, 'a.b\0c.d'));
  });

  it('refuses a config value that holds NUL', async () => {
    await expectRefused(() => tg.configSetRaw(repo, 'a.b', 'x\0y'));
  });

  it('refuses NUL in operands of the convenience API', async () => {
    await expectRefused(() => tg.add(repo, ['a\0b']));
    await expectRefused(() => tg.diff(repo, undefined, { paths: ['a\0b'] }));
  });

  it('refuses NUL in raw() argv', async () => {
    await expectRefused(() => tg.raw(repo, ['config', '--get', 'a.b\0c']));
    await expectRefused(() => tg.raw(git, ['ls-remote', 'a\0b']));
  });

  it('quotes the refused word from the redacted argv', async () => {
    const call = tg.raw(repo, ['config', 'http.extraHeader', 'Authorization: Bearer tok\0']);
    await expect(call).rejects.toThrow('(got "***")');
  });

  it('refuses NUL even when the signal has already fired', async () => {
    const controller = new AbortController();
    controller.abort();
    await expectRefused(() => tg.raw(repo, ['status', 'a\0b'], { signal: controller.signal }));
  });

  it('spawns the validated argv even when an audit callback edits the start event', async () => {
    const audited: GitContext = {
      runtime: { exec: execAdapter, fs: new NodeFsAdapter() },
      audit: {
        onAudit: (event) => {
          if (event.type === 'start') {
            event.argv.push('a\0b');
          }
        },
      },
    };
    const opened = await tg.openRepo(audited, repo.workdir);
    const before = spawned.length;
    const result = await tg.raw(opened, ['config', '--get', 'a.b-c']);
    expect(result.exitCode).toBe(1);
    expect(spawned.length).toBe(before + 1);
    expect(spawned.at(-1)?.argv.some((word) => word.includes('\0'))).toBe(false);
  });

  it('still spawns words without NUL', async () => {
    const before = spawned.length;
    const result = await tg.raw(repo, ['config', '--get', 'a.b-c']);
    expect(result.exitCode).toBe(1);
    expect(spawned.length).toBe(before + 1);
  });
});
