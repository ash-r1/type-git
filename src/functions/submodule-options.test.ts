/**
 * Real-Git tests for the remaining submodule options: update --require-init, --depth, --jobs,
 * --dissociate and --ref-format; add --dissociate and --ref-format; status --cached; summary
 * --cached and --for-status.
 */

import { execFileSync } from 'node:child_process';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { clone } from './git/clone.js';
import { init } from './git/init.js';
import { raw } from './repository.js';
import { submoduleAdd, submoduleStatus, submoduleSummary, submoduleUpdate } from './submodule.js';

const [major = 0, minor = 0]: number[] = (
  /(\d+)\.(\d+)/.exec(execFileSync('git', ['--version'], { encoding: 'utf8' })) ?? []
)
  .slice(1)
  .map(Number);
const atLeast = (wantMajor: number, wantMinor: number): boolean =>
  major > wantMajor || (major === wantMajor && minor >= wantMinor);

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

describe('submodule options', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;
  /** A repository with three commits, used as the submodule's upstream. */
  let upstream: WorktreeRepo;
  /** A superproject that records `upstream` at `sub`. */
  let superproject: WorktreeRepo;

  /** Runs a fixture command and fails loudly, so a broken fixture is not read as a result. */
  async function run(repo: WorktreeRepo, argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  function path(name: string): string {
    counter += 1;
    return join(tempDir, `${name}-${counter}`);
  }

  /** A fresh clone of the superproject whose submodule is not initialized yet. */
  async function freshClone(): Promise<WorktreeRepo> {
    return (await clone(git, `file://${superproject.workdir}`, path('clone'))) as WorktreeRepo;
  }

  /** A clone of the superproject with its submodule checked out. */
  async function initialized(): Promise<WorktreeRepo> {
    const repo = await freshClone();
    await run(repo, ['submodule', 'update', '--init']);
    return repo;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-submodule-opts-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n' +
        '[maintenance]\n\tauto = false\n[protocol "file"]\n\tallow = always\n',
    );
    git = { runtime: createNodeAdapters(), env };

    upstream = (await init(git, path('upstream'), { initialBranch: 'main' })) as WorktreeRepo;
    for (const message of ['one', 'two', 'three']) {
      await run(upstream, ['commit', '--allow-empty', '-m', message]);
    }
    superproject = (await init(git, path('super'), { initialBranch: 'main' })) as WorktreeRepo;
    await run(superproject, ['submodule', 'add', `file://${upstream.workdir}`, 'sub']);
    await run(superproject, ['commit', '-m', 'add sub']);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('requireInit initializes the submodule like init', async () => {
    const repo = await freshClone();
    await submoduleUpdate(repo, { requireInit: true });
    expect(await run(repo, ['-C', 'sub', 'rev-parse', 'HEAD'])).toBe(
      await run(upstream, ['rev-parse', 'HEAD']),
    );
  });

  it.runIf(atLeast(2, 36))('accepts filter with requireInit, which implies init', async () => {
    const repo = await freshClone();
    await submoduleUpdate(repo, { requireInit: true, filter: 'blob:none' });
    expect(await run(repo, ['-C', 'sub', 'rev-parse', 'HEAD'])).toBe(
      await run(upstream, ['rev-parse', 'HEAD']),
    );
    await expect(submoduleUpdate(repo, { filter: 'blob:none' } as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('depth clones the submodule shallow', async () => {
    const repo = await freshClone();
    await submoduleUpdate(repo, { init: true, depth: 1 });
    expect(await run(repo, ['-C', 'sub', 'rev-list', '--count', 'HEAD'])).toBe('1');
  });

  it('refuses a negative or fractional depth, which Git refuses when fetching', async () => {
    const repo = await initialized();
    // Git ignores a negative depth on the initial clone but refuses it when fetching.
    const result = await raw(repo, ['submodule', 'update', '--remote', '--depth=-1']);
    expect(result.exitCode).not.toBe(0);
    await expect(submoduleUpdate(repo, { remote: true, depth: -1 })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(submoduleUpdate(repo, { init: true, depth: 1.5 })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('jobs clones in parallel and refuses a fractional count', async () => {
    const repo = await freshClone();
    await submoduleUpdate(repo, { init: true, jobs: 2 });
    expect(await exists(join(repo.workdir, 'sub', '.git'))).toBe(true);
    await expect(submoduleUpdate(repo, { jobs: 1.5 })).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('dissociate drops the alternates that reference added on update', async () => {
    const borrowed = await freshClone();
    await submoduleUpdate(borrowed, { init: true, reference: upstream.workdir });
    const borrowedAlternates = join(borrowed.workdir, '.git/modules/sub/objects/info/alternates');
    expect(await exists(borrowedAlternates)).toBe(true);

    const repo = await freshClone();
    await submoduleUpdate(repo, { init: true, reference: upstream.workdir, dissociate: true });
    const alternates = join(repo.workdir, '.git/modules/sub/objects/info/alternates');
    expect(await exists(alternates)).toBe(false);
    expect(await run(repo, ['-C', 'sub', 'rev-parse', 'HEAD'])).toBe(
      await run(upstream, ['rev-parse', 'HEAD']),
    );
  });

  it.runIf(atLeast(2, 47))('refFormat sets the ref storage of cloned submodules', async () => {
    const repo = await freshClone();
    await submoduleUpdate(repo, { init: true, refFormat: 'reftable' });
    expect(await run(repo, ['-C', 'sub', 'rev-parse', '--show-ref-format'])).toBe('reftable');
  });

  it('refuses an unknown refFormat before running Git', async () => {
    const repo = await freshClone();
    await expect(
      submoduleUpdate(repo, { init: true, refFormat: 'packed' as never }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(await exists(join(repo.workdir, 'sub', '.git'))).toBe(false);
  });

  it('add with dissociate does not keep the reference as an alternate', async () => {
    const repo = (await init(git, path('add'), { initialBranch: 'main' })) as WorktreeRepo;
    await submoduleAdd(repo, `file://${upstream.workdir}`, 'sub', {
      reference: upstream.workdir,
      dissociate: true,
    });
    expect(await exists(join(repo.workdir, '.git/modules/sub/objects/info/alternates'))).toBe(
      false,
    );
    expect(await run(repo, ['-C', 'sub', 'rev-parse', 'HEAD'])).toBe(
      await run(upstream, ['rev-parse', 'HEAD']),
    );
  });

  it.runIf(atLeast(2, 47))('add with refFormat clones the submodule with that format', async () => {
    const repo = (await init(git, path('add'), { initialBranch: 'main' })) as WorktreeRepo;
    await submoduleAdd(repo, `file://${upstream.workdir}`, 'sub', { refFormat: 'reftable' });
    expect(await run(repo, ['-C', 'sub', 'rev-parse', '--show-ref-format'])).toBe('reftable');
  });

  it('status cached shows the commit recorded in the index', async () => {
    const repo = await initialized();
    const recorded = await run(repo, ['rev-parse', 'HEAD:sub']);
    await run(repo, ['-C', 'sub', 'checkout', '-q', 'HEAD~1']);
    const moved = await run(repo, ['-C', 'sub', 'rev-parse', 'HEAD']);

    expect(await submoduleStatus(repo)).toContain(`+${moved} sub`);
    expect(await submoduleStatus(repo, undefined, { cached: true })).toContain(`+${recorded} sub`);
  });

  it('summary cached compares HEAD with the index, and forStatus skips ignored submodules', async () => {
    const repo = await initialized();
    await run(repo, ['-C', 'sub', 'checkout', '-q', 'HEAD~1']);

    // The change is only in the work tree, so the default summary sees it and --cached does not.
    expect(await submoduleSummary(repo)).toContain('sub');
    expect((await submoduleSummary(repo, { cached: true })).trim()).toBe('');

    await run(repo, ['add', 'sub']);
    expect(await submoduleSummary(repo, { cached: true })).toContain('sub');

    await run(repo, ['config', 'submodule.sub.ignore', 'all']);
    expect(await submoduleSummary(repo, { cached: true })).toContain('sub');
    expect((await submoduleSummary(repo, { cached: true, forStatus: true })).trim()).toBe('');
  });

  it('summary refuses cached with files, in the type and in Git', async () => {
    const repo = await initialized();
    // @ts-expect-error -- cached and files cannot be combined
    const both: Parameters<typeof submoduleSummary>[1] = { cached: true, files: true };
    await expect(submoduleSummary(repo, both)).rejects.toBeInstanceOf(GitError);
  });
});
