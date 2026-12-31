import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import { CliRunner } from './cli-runner.js';

describe('convenience filter checks in global contexts', () => {
  const originalCwd = process.cwd();
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-global-probe-'));
  });

  afterEach(async () => {
    process.chdir(originalCwd);
    await rm(root, { recursive: true, force: true });
  });

  const validate = async (cwd: string) => {
    process.chdir(cwd);
    const adapters = createNodeAdapters();
    const createTempDirectory = vi.spyOn(
      adapters.fs as Required<typeof adapters.fs>,
      'createTempDirectory',
    );
    const outcome = await new CliRunner(adapters)
      .validateFilterOptions(
        { type: 'global' },
        'clone',
        { filter: 'blob:limit=-1' },
        { env: { GIT_CEILING_DIRECTORIES: root } },
      )
      .then(
        () => 'accepted',
        (error: Error) => error.name,
      );
    for (const result of createTempDirectory.mock.results) {
      expect(existsSync(await (result.value as Promise<string>))).toBe(false);
    }
    return outcome;
  };

  it('does not depend on whether process.cwd() is inside a repository', async () => {
    const repo = join(root, 'repo');
    const outside = join(root, 'outside');
    await mkdir(outside);
    expect(spawnSync('git', ['init', '--quiet', repo]).status).toBe(0);

    const inside = await validate(repo);
    const elsewhere = await validate(outside);
    expect(elsewhere).toBe(inside);
  });

  it('refuses a size whose sign rule depends on the build, without starting Git', async () => {
    // `blob:limit=-1` is read as a size by some builds and refused by others.
    const adapters = createNodeAdapters();
    adapters.exec.spawn = vi.fn();
    adapters.fs.createTempDirectory = vi.fn();
    await expect(
      new CliRunner(adapters, { gitBinary: 'selected-git' }).validateFilterOptions(
        { type: 'global' },
        'clone',
        { filter: 'blob:limit=-1' },
      ),
    ).rejects.toThrow();
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
    expect(adapters.fs.createTempDirectory).not.toHaveBeenCalled();
  });
});
