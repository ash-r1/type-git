/**
 * Real-Git tests for the remaining symbolic-ref options: --short, --[no-]recurse, -m and --delete.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { raw } from './repository.js';
import { symbolicRef, symbolicRefDelete } from './symbolic-ref.js';

const [major = 0, minor = 0]: number[] = (
  /(\d+)\.(\d+)/.exec(execFileSync('git', ['--version'], { encoding: 'utf8' })) ?? []
)
  .slice(1)
  .map(Number);
const atLeast = (wantMajor: number, wantMinor: number): boolean =>
  major > wantMajor || (major === wantMajor && minor >= wantMinor);

describe('symbolic-ref options', () => {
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

  /** A repository on `main` with one commit. */
  async function repository(): Promise<WorktreeRepo> {
    counter += 1;
    const repo = (await initRepo(git, join(tempDir, `repo-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await run(repo, ['commit', '--allow-empty', '-m', 'one']);
    return repo;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-symbolic-ref-opts-'));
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

  it('short returns the shortest unambiguous name', async () => {
    const repo = await repository();
    expect(await symbolicRef(repo, 'HEAD', undefined, { short: true })).toBe('main');
    expect(await symbolicRef(repo, 'HEAD')).toBe('refs/heads/main');
  });

  it('recurse true follows the chain on every Git version', async () => {
    const repo = await repository();
    await run(repo, ['symbolic-ref', 'refs/heads/alias', 'refs/heads/main']);
    await run(repo, ['symbolic-ref', 'HEAD', 'refs/heads/alias']);
    expect(await symbolicRef(repo, 'HEAD', undefined, { recurse: true })).toBe('refs/heads/main');
  });

  it.runIf(atLeast(2, 39))('recurse false stops after one level', async () => {
    const repo = await repository();
    await run(repo, ['symbolic-ref', 'refs/heads/alias', 'refs/heads/main']);
    await run(repo, ['symbolic-ref', 'HEAD', 'refs/heads/alias']);
    expect(await symbolicRef(repo, 'HEAD')).toBe('refs/heads/main');
    expect(await symbolicRef(repo, 'HEAD', undefined, { recurse: false })).toBe('refs/heads/alias');
    expect(await symbolicRef(repo, 'HEAD', undefined, { recurse: false, short: true })).toBe(
      'alias',
    );
  });

  it('reason is recorded in the reflog, and an empty reason is refused', async () => {
    const repo = await repository();
    await run(repo, ['branch', 'other']);
    await symbolicRef(repo, 'HEAD', 'refs/heads/other', { reason: 'switch for a test' });
    expect(await run(repo, ['reflog', '-1', '--format=%gs', 'HEAD'])).toBe('switch for a test');

    const bad = await raw(repo, ['symbolic-ref', '-m', '', 'HEAD', 'refs/heads/main']);
    expect(bad.exitCode).not.toBe(0);
    await expect(
      symbolicRef(repo, 'HEAD', 'refs/heads/main', { reason: '' }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(await symbolicRef(repo, 'HEAD')).toBe('refs/heads/other');
  });

  it('refuses names Git 2.56 refuses to write, which older Git writes as files', async () => {
    const repo = await repository();
    for (const name of [
      '../../escape',
      'hooks/zz',
      'refs/',
      'refs/a/../b',
      'refs//a',
      'head',
      'refs/heads\\..\\..\\config',
      'FETCH_HEAD',
      'MERGE_HEAD',
      'CONFIG',
      'OBJECTS',
      'MERGE_MSG',
      'COMMIT_EDITMSG',
      'BISECT_LOG',
      'BISECT_START',
      'MERGE_RR',
      'REPLACE_EDITOBJ',
      'refs/heads/a b',
      'refs/heads/.x',
      'refs/heads/x.lock',
    ]) {
      await expect(symbolicRef(repo, name, 'refs/heads/main')).rejects.toBeInstanceOf(
        GitArgumentError,
      );
    }
    for (const target of ['../../x y', 'refs/heads/a..b', 'refs/heads/a\nb']) {
      await expect(symbolicRef(repo, 'refs/heads/alias', target)).rejects.toBeInstanceOf(
        GitArgumentError,
      );
    }
    await symbolicRef(repo, 'refs/heads/alias', 'refs/heads/main');
    await symbolicRef(repo, 'MY_HEAD', 'refs/heads/main');
    await symbolicRef(repo, 'BISECT_HEAD', 'refs/heads/main');
    await symbolicRefDelete(repo, 'BISECT_HEAD');
    expect(await symbolicRef(repo, 'MY_HEAD')).toBe('refs/heads/main');
  });

  it('symbolicRefDelete deletes the symbolic ref, not its target', async () => {
    const repo = await repository();
    await run(repo, ['symbolic-ref', 'refs/heads/alias', 'refs/heads/main']);
    await symbolicRefDelete(repo, 'refs/heads/alias');
    expect(await symbolicRef(repo, 'refs/heads/alias')).toBeUndefined();
    expect((await raw(repo, ['show-ref', '--verify', '--quiet', 'refs/heads/main'])).exitCode).toBe(
      0,
    );
  });

  it('symbolicRefDelete refuses HEAD and a ref that is not symbolic', async () => {
    const repo = await repository();
    await expect(symbolicRefDelete(repo, 'HEAD')).rejects.toBeInstanceOf(GitError);
    await expect(symbolicRefDelete(repo, 'refs/heads/main')).rejects.toBeInstanceOf(GitError);
    await expect(symbolicRefDelete(repo, '-x')).rejects.toBeInstanceOf(GitArgumentError);
    expect(await symbolicRef(repo, 'HEAD')).toBe('refs/heads/main');
  });
});
