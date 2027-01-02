/**
 * Values outside the light option types, as a JavaScript caller or untyped input can pass them,
 * are refused before Git runs, or reach Git as the value they are. None of them may be dropped
 * or split into other words, which would change what Git does (for example a string `paths`
 * spread into one path per character, where `.` names every file).
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { clean } from './clean.js';
import { diff } from './diff.js';
import { fetch } from './fetch.js';
import { clone } from './git/clone.js';
import { log } from './log.js';
import { merge } from './merge.js';
import { pull } from './pull.js';
import { push } from './push.js';
import { remoteAdd } from './remote.js';
import { raw } from './repository.js';
import { stashPush } from './stash.js';
import {
  submoduleAbsorbGitDirs,
  submoduleInit,
  submoduleStatus,
  submoduleSync,
} from './submodule.js';

describe('dynamic values outside the light option types', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;

  async function run(argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-dynamic-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    repo = (await initRepo(git, join(tempDir, 'repo'), { initialBranch: 'main' })) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'a.txt'), 'a\n');
    await run(['add', '--', '.']);
    await run(['commit', '-m', 'first']);
    await run(['remote', 'add', 'origin', join(tempDir, 'missing.git')]);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('refuses a string paths instead of splitting it into one path per character', async () => {
    await writeFile(join(repo.workdir, 'keep.log'), 'untracked\n');
    await writeFile(join(repo.workdir, 'a.txt'), 'changed\n');
    // Spread, 'a.txt' would give the pathspecs a . t x t, and `.` matches every file.
    const paths = 'a.txt' as unknown as string[];
    await expect(clean(repo, { force: true, paths })).rejects.toThrow(
      'clean: paths must be an array of strings',
    );
    await expect(readFile(join(repo.workdir, 'keep.log'), 'utf8')).resolves.toBe('untracked\n');
    await expect(stashPush(repo, { paths })).rejects.toThrow(
      'stashPush: paths must be an array of strings',
    );
    expect(await run(['stash', 'list'])).toBe('');
    await expect(log(repo, { paths })).rejects.toThrow('log: paths must be an array of strings');
    await expect(diff(repo, undefined, { paths })).rejects.toThrow(
      'diff: paths must be an array of strings',
    );
    // An array still works.
    expect(
      (await log(repo, { paths: Object.freeze(['a.txt']) as unknown as string[] })).map(
        (commit) => commit.subject,
      ),
    ).toEqual(['first']);
    await run(['checkout', '--', 'a.txt']);
    await rm(join(repo.workdir, 'keep.log'));
  });

  it('does not drop an empty push remote or repo, which would push to the default remote', async () => {
    // Without a refspec, `remote: ''` used to run a bare `git push`; Git refuses `git push ''`.
    const error = await push(repo, { remote: '' }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GitError);
    expect(error).not.toBeInstanceOf(GitArgumentError);
    expect((error as GitError).context.argv?.at(-1)).toBe('');
    await expect(push(repo, { repo: '' })).rejects.toThrow('push: repo must not be empty');
    await expect(push(repo, { repo: ['x'] as unknown as string })).rejects.toThrow(
      'push: repo must be a string',
    );
  });

  it('refuses an empty fetch remote, which would fetch the default remote', async () => {
    await expect(fetch(repo, { remote: '' })).rejects.toThrow('fetch: remote must not be empty');
  });

  it('refuses a string submodule path list instead of splitting it', async () => {
    const paths = 'lib.x' as unknown as string[];
    await expect(submoduleStatus(repo, paths)).rejects.toThrow(
      'submoduleStatus: paths must be an array of strings',
    );
    await expect(submoduleInit(repo, paths)).rejects.toThrow(
      'submoduleInit: paths must be an array of strings',
    );
    await expect(submoduleSync(repo, paths)).rejects.toThrow(
      'submoduleSync: paths must be an array of strings',
    );
    await expect(submoduleAbsorbGitDirs(repo, { paths })).rejects.toThrow(
      'submoduleAbsorbGitDirs: paths must be an array of strings',
    );
    // A readonly array still works.
    await expect(submoduleStatus(repo, Object.freeze([]) as unknown as string[])).resolves.toBe('');
  });

  it('refuses ff and mirror values outside the type instead of dropping them', async () => {
    const ff = '--squash' as unknown as 'only';
    await expect(merge(repo, 'main', { ff })).rejects.toThrow("merge: ff must be 'only'");
    await expect(pull(repo, { ff })).rejects.toThrow("pull: ff must be 'only'");
    // The values of the type still work: main is already up to date with itself.
    await merge(repo, 'main', { ff: true });
    await merge(repo, 'main', { ff: false });
    const mirror = 'both' as unknown as 'fetch';
    await expect(remoteAdd(repo, 'up', join(tempDir, 'up.git'), { mirror })).rejects.toThrow(
      "remoteAdd: mirror must be 'fetch' or 'push'",
    );
  });

  it('refuses a clone string option given as an array instead of dropping it', async () => {
    for (const key of ['branch', 'revision', 'template', 'referenceIfAble', 'bundleUri']) {
      await expect(
        clone(git, join(tempDir, 'missing.git'), join(tempDir, `clone-${key}`), {
          [key]: ['main'],
        } as never),
      ).rejects.toThrow(`clone: ${key} must be a string (got array).`);
    }
  });
});
