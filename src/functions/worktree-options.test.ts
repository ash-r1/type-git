/**
 * Real-Git tests for the remaining worktree and init options: -B, --reason, --guess-remote,
 * --relative-paths and init's --ref-format.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { clone } from './git/clone.js';
import { raw } from './repository.js';
import { worktreeAdd, worktreeMove, worktreeRepair } from './worktree.js';

const [major = 0, minor = 0]: number[] = (
  /(\d+)\.(\d+)/.exec(execFileSync('git', ['--version'], { encoding: 'utf8' })) ?? []
)
  .slice(1)
  .map(Number);
const atLeast = (wantMajor: number, wantMinor: number): boolean =>
  major > wantMajor || (major === wantMajor && minor >= wantMinor);

describe('worktree and init options', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;

  /** Runs a fixture command and fails loudly, so a broken fixture is not read as a result. */
  async function run(repo: WorktreeRepo, argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  /** A repository on `main` with two commits. */
  async function twoCommits(): Promise<WorktreeRepo> {
    counter += 1;
    const repo = (await initRepo(git, join(tempDir, `repo-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await run(repo, ['commit', '--allow-empty', '-m', 'one']);
    await run(repo, ['commit', '--allow-empty', '-m', 'two']);
    return repo;
  }

  function path(name: string): string {
    counter += 1;
    return join(tempDir, `${name}-${counter}`, name);
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-worktree-opts-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('forceBranch resets an existing branch to the commit-ish', async () => {
    const repo = await twoCommits();
    await run(repo, ['branch', 'topic', 'main~1']);
    const tip = await run(repo, ['rev-parse', 'main']);
    const wt = await worktreeAdd(repo, path('topic'), { forceBranch: 'topic', commitish: 'main' });
    expect(await run(repo, ['rev-parse', 'topic'])).toBe(tip);
    expect(await run(wt, ['symbolic-ref', '--short', 'HEAD'])).toBe('topic');
  });

  it('forceBranch is refused for a branch checked out elsewhere, even with force', async () => {
    const repo = await twoCommits();
    await expect(
      worktreeAdd(repo, path('main'), { forceBranch: 'main', commitish: 'main~1', force: true }),
    ).rejects.toThrow(GitError);
  });

  it('refuses forceBranch with branch or detach, and lockReason without lock', async () => {
    const repo = await twoCommits();
    await expect(
      worktreeAdd(repo, path('x'), { branch: 'a', forceBranch: 'b' } as never),
    ).rejects.toThrow(GitArgumentError);
    await expect(
      worktreeAdd(repo, path('x'), { detach: true, forceBranch: 'b' } as never),
    ).rejects.toThrow(GitArgumentError);
    await expect(worktreeAdd(repo, path('x'), { lockReason: 'why' } as never)).rejects.toThrow(
      GitArgumentError,
    );
    await expect(worktreeAdd(repo, path('x'), { forceBranch: '-x' })).rejects.toThrow(
      GitArgumentError,
    );
  });

  it('passes guessRemote with branch or forceBranch, where Git starts at HEAD', async () => {
    const repo = await twoCommits();
    const head = await run(repo, ['rev-parse', 'HEAD']);
    const guessed = await worktreeAdd(repo, path('x'), { guessRemote: true, branch: 'feature' });
    expect(await run(guessed, ['rev-parse', 'HEAD'])).toBe(head);
    const forced = await worktreeAdd(repo, path('y'), { guessRemote: true, forceBranch: 'f2' });
    expect(await run(forced, ['rev-parse', 'HEAD'])).toBe(head);
    const off = await worktreeAdd(repo, path('off'), { guessRemote: false, branch: 'off' });
    expect(await run(off, ['rev-parse', 'HEAD'])).toBe(head);
  });

  it('shows that Git starts a -b branch at HEAD even when --guess-remote finds a remote branch', async () => {
    const repo = await twoCommits();
    const head = await run(repo, ['rev-parse', 'HEAD']);
    const base = await run(repo, ['rev-parse', 'HEAD~1']);
    await run(repo, ['remote', 'add', 'origin', repo.workdir]);
    await run(repo, ['update-ref', 'refs/remotes/origin/feature', base]);
    // With -b, Git ignores --guess-remote: the branch starts at HEAD, not at origin/feature.
    await run(repo, ['worktree', 'add', '--guess-remote', '-b', 'other', path('feature')]);
    expect(await run(repo, ['rev-parse', 'refs/heads/other'])).toBe(head);
    // Without -b, the same path makes a branch feature at origin/feature.
    await run(repo, ['worktree', 'add', '--guess-remote', path('feature')]);
    expect(await run(repo, ['rev-parse', 'refs/heads/feature'])).toBe(base);
  });

  it.skipIf(!atLeast(2, 33))('records the lock reason', async () => {
    const repo = await twoCommits();
    const where = path('locked');
    await worktreeAdd(repo, where, { detach: true, lock: true, lockReason: 'on a USB drive' });
    const list = await run(repo, ['worktree', 'list', '--porcelain']);
    expect(list).toContain('locked on a USB drive');
  });

  it('guessRemote bases the new branch on the same-named remote-tracking branch', async () => {
    const upstream = await twoCommits();
    await run(upstream, ['branch', 'feature', 'main~1']);
    counter += 1;
    const local = (await clone(
      git,
      upstream.workdir,
      join(tempDir, `clone-${counter}`),
    )) as WorktreeRepo;
    const remoteTip = await run(local, ['rev-parse', 'origin/feature']);

    const guessed = await worktreeAdd(local, path('feature'), { guessRemote: true });
    expect(await run(guessed, ['rev-parse', 'HEAD'])).toBe(remoteTip);
    expect(await run(local, ['config', 'branch.feature.merge'])).toBe('refs/heads/feature');

    counter += 1;
    const other = (await clone(
      git,
      upstream.workdir,
      join(tempDir, `clone-${counter}`),
    )) as WorktreeRepo;
    await run(other, ['config', 'worktree.guessRemote', 'true']);
    const head = await run(other, ['rev-parse', 'HEAD']);
    const plain = await worktreeAdd(other, path('feature'), { guessRemote: false });
    expect(await run(plain, ['rev-parse', 'HEAD'])).toBe(head);
    expect(head).not.toBe(remoteTip);
  });

  it('track applies only when Git creates a branch, and Git refuses it otherwise', async () => {
    const upstream = await twoCommits();
    await run(upstream, ['branch', 'feature', 'main~1']);
    counter += 1;
    const local = (await clone(
      git,
      upstream.workdir,
      join(tempDir, `clone-${counter}`),
    )) as WorktreeRepo;
    await run(local, ['config', 'branch.autoSetupMerge', 'always']);

    // A commit-ish that names only a remote-tracking branch makes Git create the local branch,
    // so 'no' overrides branch.autoSetupMerge.
    await worktreeAdd(local, path('feature'), { commitish: 'feature', track: 'no' });
    expect(await run(local, ['rev-parse', 'feature'])).toBe(
      await run(local, ['rev-parse', 'origin/feature']),
    );
    expect((await raw(local, ['config', 'branch.feature.merge'])).exitCode).toBe(1);

    // An existing local branch, or a commit, creates no branch: Git refuses --[no-]track and adds
    // no worktree.
    await run(local, ['branch', 'other', 'main']);
    for (const commitish of ['other', 'main~1']) {
      for (const track of [true, 'no'] as const) {
        const where = path('refused');
        const error = await worktreeAdd(local, where, { commitish, track }).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(GitError);
        expect(error).not.toBeInstanceOf(GitArgumentError);
        expect((error as GitError).context.stderr).toContain('--[no-]track can only be used');
        expect(await run(local, ['worktree', 'list', '--porcelain'])).not.toContain(where);
      }
    }

    // Without a commit-ish Git names the branch after the path and creates it, unless a branch of
    // that name already exists.
    await worktreeAdd(local, path('fresh'), { track: 'no' });
    expect(await run(local, ['rev-parse', '--verify', 'fresh'])).toBe(
      await run(local, ['rev-parse', 'HEAD']),
    );
    const error = await worktreeAdd(local, path('other'), { track: true }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).context.stderr).toContain('--[no-]track can only be used');
  });

  it.skipIf(!atLeast(2, 48))('relativePaths picks relative or absolute links', async () => {
    const repo = await twoCommits();
    const where = path('rel');
    const wt = await worktreeAdd(repo, where, { detach: true, relativePaths: true });
    // false overrides worktree.useRelativePaths=true.
    await run(repo, ['config', 'worktree.useRelativePaths', 'true']);
    const absWhere = path('abs');
    await worktreeAdd(repo, absWhere, { detach: true, relativePaths: false });
    const absGitFile = (await readFile(join(absWhere, '.git'), 'utf8')).replace(/^gitdir: /, '');
    expect(isAbsolute(absGitFile.trim())).toBe(true);
    const gitFile = async (): Promise<string> =>
      (await readFile(join(where, '.git'), 'utf8')).replace(/^gitdir: /, '').trim();
    expect(isAbsolute(await gitFile())).toBe(false);

    counter += 1;
    const moved = join(tempDir, `moved-${counter}`);
    await worktreeMove(repo, where, moved, { relativePaths: false });
    const movedGitFile = (await readFile(join(moved, '.git'), 'utf8'))
      .replace(/^gitdir: /, '')
      .trim();
    expect(isAbsolute(movedGitFile)).toBe(true);

    await run(repo, ['config', 'worktree.useRelativePaths', 'false']);
    await worktreeRepair(repo, [moved], { relativePaths: true });
    const repaired = (await readFile(join(moved, '.git'), 'utf8')).replace(/^gitdir: /, '').trim();
    expect(isAbsolute(repaired)).toBe(false);
    expect(wt.workdir).toBe(where);
  });

  it.skipIf(!atLeast(2, 45))('init refFormat chooses the ref storage format', async () => {
    counter += 1;
    const repo = (await initRepo(git, join(tempDir, `reftable-${counter}`), {
      refFormat: 'reftable',
    })) as WorktreeRepo;
    expect(await run(repo, ['rev-parse', '--show-ref-format'])).toBe('reftable');
  });

  it('init refuses an unknown ref format', async () => {
    await expect(
      initRepo(git, join(tempDir, 'bogus-format'), { refFormat: 'bogus' as never }),
    ).rejects.toThrow(GitArgumentError);
  });
});
