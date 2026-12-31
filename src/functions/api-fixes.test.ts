/**
 * Real-Git tests for merge/rebase --continue without a terminal, the category of a rebase
 * conflict, show() under color.ui=always, branchList with all and remotes, and error messages
 * that name the function.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { branchList } from './branch.js';
import { mergeEx as merge } from './extended/merge.js';
import { rebase } from './rebase.js';
import { raw } from './repository.js';
import { show } from './show.js';

describe('function API fixes', () => {
  let tempDir: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let counter = 0;

  async function run(target: WorktreeRepo, argv: string[]): Promise<string> {
    const result = await raw(target, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  /** A repository where main and topic change the same line of f. */
  async function conflicting(): Promise<WorktreeRepo> {
    counter += 1;
    const target = (await initRepo(git, join(tempDir, `repo-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await writeFile(join(target.workdir, 'f'), 'base\n');
    await run(target, ['add', 'f']);
    await run(target, ['commit', '-m', 'base']);
    await run(target, ['checkout', '-q', '-b', 'topic']);
    await writeFile(join(target.workdir, 'f'), 'topic\n');
    await run(target, ['commit', '-q', '-am', 'topic change']);
    await run(target, ['checkout', '-q', 'main']);
    await writeFile(join(target.workdir, 'f'), 'main\n');
    await run(target, ['commit', '-q', '-am', 'main change']);
    return target;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-api-fixes-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL. No editor
    // variable is set, as in an application without a terminal.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
  });

  beforeEach(async () => {
    repo = await conflicting();
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('merge continue concludes a resolved merge without an editor', async () => {
    // A cleanup mode that keeps comment lines: Git's template must not end up in the commit.
    await run(repo, ['config', 'commit.cleanup', 'whitespace']);
    const result = await merge(repo, 'topic');
    expect(result.success).toBe(false);
    await writeFile(join(repo.workdir, 'f'), 'resolved\n');
    await run(repo, ['add', 'f']);
    const done = await merge(repo, '', { continue: true });
    expect(done.success).toBe(true);
    expect(await run(repo, ['rev-list', '--parents', '-n', '1', 'HEAD'])).toMatch(/^\S+ \S+ \S+$/);
    expect(await run(repo, ['log', '-1', '--format=%s'])).toMatch(/^Merge branch 'topic'/);
    expect(await run(repo, ['log', '-1', '--format=%B'])).not.toMatch(/^#/m);
  });

  it('merge continue leaves the scissors cleanup as configured', async () => {
    await run(repo, ['config', 'commit.cleanup', 'scissors']);
    const result = await merge(repo, 'topic', { message: 'Merge topic\n\n#42 tracked here' });
    expect(result.success).toBe(false);
    await writeFile(join(repo.workdir, 'f'), 'resolved\n');
    await run(repo, ['add', 'f']);
    await merge(repo, '', { continue: true });
    expect(await run(repo, ['log', '-1', '--format=%B'])).toMatch(
      /^Merge topic\n\n#42 tracked here/,
    );
  });

  it('a rebase conflict has category conflict, and continue finishes without an editor', async () => {
    await run(repo, ['checkout', '-q', 'topic']);
    // A later pick whose message starts with the comment character must keep its message.
    await writeFile(join(repo.workdir, 'g'), 'g\n');
    await run(repo, ['add', 'g']);
    await run(repo, ['commit', '-q', '-m', '#456 add g\n\nDetails of g']);
    const error = await rebase(repo, { upstream: 'main' }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).category).toBe('conflict');
    await writeFile(join(repo.workdir, 'f'), 'resolved\n');
    await run(repo, ['add', 'f']);
    await rebase(repo, { continue: true });
    expect(await run(repo, ['log', '-1', '--format=%B'])).toBe('#456 add g\n\nDetails of g');
    expect(await run(repo, ['log', '-1', '--format=%B', 'HEAD~1'])).toBe('topic change');
    expect(await run(repo, ['rev-parse', 'HEAD~2'])).toBe(await run(repo, ['rev-parse', 'main']));
  });

  it('show returns plain text under color.ui=always', async () => {
    await run(repo, ['config', 'color.ui', 'always']);
    const text = await show(repo, 'HEAD');
    expect(text).toContain('main change');
    // biome-ignore lint/suspicious/noControlCharactersInRegex: looking for escape codes
    expect(text).not.toMatch(/\u001b\[/);
  });

  it('branchList with all and remotes lists local and remote branches', async () => {
    await run(repo, ['update-ref', 'refs/remotes/origin/main', 'main']);
    const names = (await branchList(repo, { all: true, remotes: true })).map((b) => b.name);
    expect(names).toEqual(expect.arrayContaining(['main', 'topic', 'origin/main']));
  });

  it('error messages name the function', async () => {
    await expect(branchList(repo, { contains: '' })).rejects.toThrow(/^branchList: /);
    await expect(branchList(repo, { contains: '' })).rejects.toBeInstanceOf(GitArgumentError);
  });
});
