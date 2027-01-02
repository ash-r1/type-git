/**
 * Real-Git tests for the remaining submodule options: update --require-init, --depth, --jobs,
 * --dissociate and --ref-format; add --dissociate and --ref-format; status --cached; summary
 * --cached and --for-status.
 */

import { execFileSync } from 'node:child_process';
import { access, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { SubmoduleSetBranchOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { clone } from './git/clone.js';
import { openRepo } from './git/open.js';
import { raw } from './repository.js';
import {
  submoduleAbsorbGitDirs,
  submoduleAdd,
  submoduleSetBranch,
  submoduleStatus,
  submoduleSummary,
  submoduleUpdate,
} from './submodule.js';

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

    upstream = (await initRepo(git, path('upstream'), { initialBranch: 'main' })) as WorktreeRepo;
    for (const message of ['one', 'two', 'three']) {
      await run(upstream, ['commit', '--allow-empty', '-m', message]);
    }
    superproject = (await initRepo(git, path('super'), { initialBranch: 'main' })) as WorktreeRepo;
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

  it('paths updates only the submodules named', async () => {
    const two = (await initRepo(git, path('two'), { initialBranch: 'main' })) as WorktreeRepo;
    for (const name of ['a', 'b']) {
      await run(two, ['submodule', 'add', `file://${upstream.workdir}`, name]);
    }
    await run(two, ['commit', '-m', 'add a and b']);
    const repo = (await clone(git, `file://${two.workdir}`, path('two-clone'))) as WorktreeRepo;
    await submoduleUpdate(repo, { init: true, paths: ['b'] });
    expect(await exists(join(repo.workdir, 'b', '.git'))).toBe(true);
    expect(await exists(join(repo.workdir, 'a', '.git'))).toBe(false);
    await expect(submoduleUpdate(repo, { init: true, paths: ['nosuch'] })).rejects.toBeInstanceOf(
      GitError,
    );
    await expect(
      // @ts-expect-error -- a string would be spread into one path per character
      submoduleUpdate(repo, { init: true, paths: 'a' }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    // After `--` a leading dash is a path, not an option.
    await expect(submoduleUpdate(repo, { paths: ['-a'] })).rejects.toThrow(/did not match/);
    expect(await exists(join(repo.workdir, 'a', '.git'))).toBe(false);
    await submoduleUpdate(repo, { init: true, paths: [] });
    expect(await exists(join(repo.workdir, 'a', '.git'))).toBe(true);
  });

  it('depth clones the submodule shallow', async () => {
    const repo = await freshClone();
    await submoduleUpdate(repo, { init: true, depth: 1 });
    expect(await run(repo, ['-C', 'sub', 'rev-list', '--count', 'HEAD'])).toBe('1');
  });

  it('refuses a depth below 1 or fractional, which Git versions treat differently', async () => {
    const repo = await initialized();
    // Git ignores a negative depth on the initial clone but refuses it when fetching.
    const result = await raw(repo, ['submodule', 'update', '--remote', '--depth=-1']);
    expect(result.exitCode).not.toBe(0);
    for (const depth of [-1, 0, 1.5]) {
      await expect(submoduleUpdate(repo, { remote: true, depth })).rejects.toBeInstanceOf(
        GitArgumentError,
      );
    }
  });

  it('jobs clones in parallel and refuses a count below 1, on which Git aborts', async () => {
    const repo = await freshClone();
    await submoduleUpdate(repo, { init: true, jobs: 2 });
    expect(await exists(join(repo.workdir, 'sub', '.git'))).toBe(true);
    // From Git 2.39 until 2.98 --jobs=0 aborts; Git 2.98 maps 0 to the number of CPUs. type-git keeps
    // refusing 0 on every version.
    if (atLeast(2, 39)) {
      const zero = await raw(repo, ['submodule', 'update', '--jobs=0']);
      expect(zero.exitCode === 0).toBe(atLeast(2, 98));
    }
    for (const jobs of [0, -1, 1.5]) {
      await expect(submoduleUpdate(repo, { jobs })).rejects.toBeInstanceOf(GitArgumentError);
    }
  });

  it('builds the arguments from the options as validated, even if the caller changes them', async () => {
    const repo = await freshClone();
    const opts = { init: true, jobs: 2 };
    const pending = submoduleUpdate(repo, opts);
    // Without the snapshot the command would drop `--init` and leave the submodule unchecked out.
    opts.init = false;
    opts.jobs = 0;
    await pending;
    expect(await exists(join(repo.workdir, 'sub', '.git'))).toBe(true);
  });

  it('reads options inherited from a prototype, such as getters of a class instance', async () => {
    class UpdateOptions {
      public get init(): boolean {
        return true;
      }
      public get jobs(): number {
        return 2;
      }
    }
    const repo = await freshClone();
    await submoduleUpdate(repo, new UpdateOptions());
    expect(await exists(join(repo.workdir, 'sub', '.git'))).toBe(true);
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
    const repo = (await initRepo(git, path('add'), { initialBranch: 'main' })) as WorktreeRepo;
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
    const repo = (await initRepo(git, path('add'), { initialBranch: 'main' })) as WorktreeRepo;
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

  it('summary refuses cached with files before running Git, as Git refuses them', async () => {
    const repo = await initialized();
    const result = await raw(repo, ['submodule', 'summary', '--cached', '--files']);
    expect(result.exitCode).not.toBe(0);
    // @ts-expect-error -- the types refuse cached with files too
    await expect(submoduleSummary(repo, { cached: true, files: true })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await submoduleSummary(repo, { cached: true, files: false });
  });

  it('summary forStatus alone skips ignored submodules', async () => {
    const repo = await initialized();
    await run(repo, ['-C', 'sub', 'checkout', '-q', 'HEAD~1']);
    await run(repo, ['config', 'submodule.sub.ignore', 'all']);
    expect(await submoduleSummary(repo)).toContain('sub');
    expect((await submoduleSummary(repo, { forStatus: true })).trim()).toBe('');
  });

  it('add refuses an unknown refFormat before running Git', async () => {
    const repo = (await initRepo(git, path('add'), { initialBranch: 'main' })) as WorktreeRepo;
    await expect(
      submoduleAdd(repo, `file://${upstream.workdir}`, 'sub', { refFormat: 'packed' as never }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(await exists(join(repo.workdir, 'sub'))).toBe(false);
  });

  it('status combines cached with recursive', async () => {
    const repo = await initialized();
    const recorded = await run(repo, ['rev-parse', 'HEAD:sub']);
    expect(await submoduleStatus(repo, undefined, { cached: true, recursive: true })).toContain(
      `${recorded} sub`,
    );
  });

  it('absorbGitDirs paths absorbs only the named submodules', async () => {
    const repo = (await initRepo(git, path('absorb'), { initialBranch: 'main' })) as WorktreeRepo;
    for (const name of ['one', 'two']) {
      await run(repo, ['clone', '-q', `file://${upstream.workdir}`, name]);
      await run(repo, ['submodule', 'add', `file://${upstream.workdir}`, name]);
    }
    const isDirectory = async (name: string) =>
      (await stat(join(repo.workdir, name, '.git'))).isDirectory();
    expect(await isDirectory('one')).toBe(true);
    expect(await isDirectory('two')).toBe(true);

    await submoduleAbsorbGitDirs(repo, { paths: ['one'] });
    expect(await isDirectory('one')).toBe(false);
    expect(await isDirectory('two')).toBe(true);
  });

  it('setBranch refuses default with a non-empty branch, which Git refuses together', async () => {
    const repo = await initialized();
    const result = await raw(repo, [
      'submodule',
      'set-branch',
      '--default',
      '--branch',
      'dev',
      '--',
      'sub',
    ]);
    expect(result.exitCode).not.toBe(0);
    const branchOf = () => raw(repo, ['config', '-f', '.gitmodules', 'submodule.sub.branch']);
    await submoduleSetBranch(repo, 'sub', 'dev');
    expect((await branchOf()).stdout.trim()).toBe('dev');
    // Dropping the branch would run --default, which removes the setting the caller asked for.
    await expect(
      // @ts-expect-error -- default with a non-empty literal branch is refused by the types too
      submoduleSetBranch(repo, 'sub', 'main', { default: true }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    const dynamic: string = 'main';
    await expect(submoduleSetBranch(repo, 'sub', dynamic, { default: true })).rejects.toThrow(
      /default removes the branch setting/,
    );
    expect((await branchOf()).stdout.trim()).toBe('dev');
    await submoduleSetBranch(repo, 'sub', '', { default: true });
    expect((await branchOf()).exitCode).toBe(1);
    // With no branch left, Git fails without a message; the error names the likely cause.
    const silent = await raw(repo, ['submodule', 'set-branch', '--default', '--', 'sub']);
    expect(silent.exitCode).not.toBe(0);
    expect(silent.stderr.trim()).toBe('');
    const error = await submoduleSetBranch(repo, 'sub', '', { default: true }).catch((e) => e);
    expect(error).toBeInstanceOf(GitError);
    expect(error.message).toMatch(/exited with code \d+ and no message.*"sub" has no branch set/);
    expect(error.context.exitCode).toBe(silent.exitCode);
    // A failure Git explains keeps Git's message.
    const explained = await submoduleSetBranch(repo, 'nosuch', '', { default: true }).catch(
      (e) => e,
    );
    expect(explained).toBeInstanceOf(GitError);
    expect(explained.context.stderr.trim()).not.toBe('');
    expect(explained.message).not.toMatch(/and no message/);
    expect(explained.message).toMatch(/nosuch/);
    // So does a Git that cannot be started, which has no stderr either.
    const runtime = createNodeAdapters();
    const spawn = runtime.exec.spawn.bind(runtime.exec);
    runtime.exec.spawn = async (options, handlers) => {
      if (options.argv.includes('set-branch')) {
        throw Object.assign(new Error('spawn git ENOENT'), { code: 'ENOENT' });
      }
      return spawn(options, handlers);
    };
    const unstartable = await openRepo({ ...git, runtime }, repo.workdir);
    const spawnError = await submoduleSetBranch(unstartable, 'sub', '', { default: true }).catch(
      (e) => e,
    );
    expect(spawnError).toMatchObject({ kind: 'SpawnFailed' });
    expect(spawnError.message).not.toMatch(/no branch set/);
  });

  it('setBranch refuses an empty branch without default, which Git refuses', async () => {
    const repo = await initialized();
    expect(
      (await raw(repo, ['submodule', 'set-branch', '--branch', '', '--', 'sub'])).exitCode,
    ).not.toBe(0);
    await expect(submoduleSetBranch(repo, 'sub', '')).rejects.toThrow(/pass default: true/);
    await expect(submoduleSetBranch(repo, 'sub', '', { default: false })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });

  it('setBranch types: default follows the branch argument', () => {
    const typesOnly = (repo: WorktreeRepo, dynamic: string, flag: boolean, either: '' | 'dev') => {
      void submoduleSetBranch(repo, 'sub', 'dev', { default: false });
      void submoduleSetBranch(repo, 'sub', 'dev', { default: undefined });
      void submoduleSetBranch(repo, 'sub', '', { default: true });
      void submoduleSetBranch(repo, 'sub', dynamic, { default: flag });
      // A union that includes '' is checked at runtime only.
      void submoduleSetBranch(repo, 'sub', either, { default: true });
      // @ts-expect-error -- a boolean flag with a non-empty literal branch may be true
      void submoduleSetBranch(repo, 'sub', 'dev', { default: flag });
      // Options typed by annotation do not widen the branch argument.
      const annotated: SubmoduleSetBranchOpts = { default: true };
      // @ts-expect-error -- default with a non-empty literal branch, through an annotated variable
      void submoduleSetBranch(repo, 'sub', 'dev', annotated);
    };
    expect(typeof typesOnly).toBe('function');
  });
});
