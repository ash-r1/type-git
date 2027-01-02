/**
 * Real-Git tests for usability fixes: merge without a branch, status enum values,
 * log paths, the message of a stash pop conflict, and strict argument errors.
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import { commandArguments } from '../commands/build.js';
import type { GitContext } from '../core/context.js';
import type { StatusOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { add } from './add.js';
import { mergeEx as merge } from './extended/merge.js';
import { clone } from './git/clone.js';
import { openRepo } from './git/open.js';
import { log } from './log.js';
import { merge as mergeOnce } from './merge.js';
import { pull } from './pull.js';
import { push } from './push.js';
import { raw } from './repository.js';
import { stashPop } from './stash.js';
import { status } from './status.js';

describe('usability fixes', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;

  async function run(target: WorktreeRepo, argv: string[]): Promise<string> {
    const result = await raw(target, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  async function fresh(): Promise<WorktreeRepo> {
    counter += 1;
    const target = (await initRepo(git, join(tempDir, `repo-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await writeFile(join(target.workdir, 'f'), 'base\n');
    await run(target, ['add', 'f']);
    await run(target, ['commit', '-q', '-m', 'base']);
    return target;
  }

  async function conflicting(): Promise<WorktreeRepo> {
    const target = await fresh();
    await run(target, ['checkout', '-q', '-b', 'topic']);
    await writeFile(join(target.workdir, 'f'), 'topic\n');
    await run(target, ['commit', '-q', '-am', 'topic change']);
    await run(target, ['checkout', '-q', 'main']);
    await writeFile(join(target.workdir, 'f'), 'main\n');
    await run(target, ['commit', '-q', '-am', 'main change']);
    return target;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-usability-'));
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

  it('merge aborts and continues without a branch', async () => {
    const repo = await conflicting();
    expect((await merge(repo, 'topic')).success).toBe(false);
    expect(await merge(repo, { abort: true })).toEqual({ success: true });
    expect(await run(repo, ['status', '--porcelain'])).toBe('');

    expect((await merge(repo, 'topic')).success).toBe(false);
    await writeFile(join(repo.workdir, 'f'), 'resolved\n');
    await run(repo, ['add', 'f']);
    const done = await merge(repo, { continue: true });
    expect(done.success).toBe(true);
    expect(await run(repo, ['rev-list', '--parents', '-n', '1', 'HEAD'])).toMatch(/^\S+ \S+ \S+$/);
  });

  it('merge without a branch merges the upstream, as git merge does', async () => {
    const repo = await fresh();
    const base = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['checkout', '-q', '-b', 'topic']);
    await writeFile(join(repo.workdir, 'f'), 'topic\n');
    await run(repo, ['commit', '-q', '-am', 'topic change']);
    const tip = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['checkout', '-q', 'main']);
    // No upstream yet: Git refuses, and type-git leaves that to Git.
    await expect(mergeOnce(repo)).rejects.toThrow(GitError);
    await expect(merge(repo, {})).rejects.toThrow(GitError);
    // A local branch can be the upstream (branch.main.remote is '.').
    await run(repo, ['branch', '-q', '--set-upstream-to=topic']);
    expect(await merge(repo, {})).toEqual({ success: true, hash: tip, fastForward: true });
    await run(repo, ['reset', '-q', '--hard', base]);
    await mergeOnce(repo, { ff: 'only' });
    expect(await run(repo, ['rev-parse', 'HEAD'])).toBe(tip);
    await run(repo, ['reset', '-q', '--hard', base]);
    await mergeOnce(repo);
    expect(await run(repo, ['rev-parse', 'HEAD'])).toBe(tip);
    // Control flags that are all false start the merge too, as `git merge` with no flag does.
    await run(repo, ['reset', '-q', '--hard', base]);
    await mergeOnce(repo, { abort: false, continue: false, quit: false });
    expect(await run(repo, ['rev-parse', 'HEAD'])).toBe(tip);
    // With several branch.main.merge values Git merges them all; here it fast-forwards to the
    // descendant, which @{upstream} (the first value) is not.
    await run(repo, ['reset', '-q', '--hard', base]);
    await run(repo, ['branch', '-q', '-f', 'first', base]);
    await run(repo, ['config', 'branch.main.merge', 'refs/heads/first']);
    await run(repo, ['config', '--add', 'branch.main.merge', 'refs/heads/topic']);
    expect(await merge(repo, {})).toEqual({ success: true, hash: tip, fastForward: true });
    // Git maps each value through the remote's fetch refspecs first, for `.` too, and uses the
    // last branch.main.remote. A `$` in the branch name is kept as it is.
    await run(repo, ['reset', '-q', '--hard', base]);
    await run(repo, ['branch', '-q', '-f', 'topic$&', base]);
    await run(repo, ['update-ref', 'refs/remotes/local/first', base]);
    await run(repo, ['update-ref', 'refs/remotes/local/topic$&', tip]);
    await run(repo, ['config', 'remote...fetch', '+refs/heads/*:refs/remotes/local/*']);
    await run(repo, ['config', '--unset-all', 'branch.main.merge']);
    await run(repo, ['config', 'branch.main.merge', 'refs/heads/first']);
    await run(repo, ['config', '--add', 'branch.main.merge', 'refs/heads/topic$&']);
    await run(repo, ['config', 'branch.main.remote', 'elsewhere']);
    await run(repo, ['config', '--add', 'branch.main.remote', '.']);
    expect(await merge(repo, {})).toEqual({ success: true, hash: tip, fastForward: true });
    // A fast-forward to an existing merge commit whose first parent is HEAD is still one.
    const existing = (
      await raw(repo, [
        'commit-tree',
        `${tip}^{tree}`,
        '-p',
        base,
        '-p',
        tip,
        '-m',
        'existing merge',
      ])
    ).stdout.trim();
    await run(repo, ['reset', '-q', '--hard', base]);
    await run(repo, ['update-ref', 'refs/remotes/local/topic$&', existing]);
    expect(await merge(repo, {})).toEqual({ success: true, hash: existing, fastForward: true });
    // A merge commit is no fast-forward, with several upstreams too.
    await run(repo, ['reset', '-q', '--hard', base]);
    await writeFile(join(repo.workdir, 'g'), 'main\n');
    await run(repo, ['add', 'g']);
    await run(repo, ['commit', '-q', '-m', 'main change']);
    // A symbolic ref to main also points at the new merge commit.
    await run(repo, ['symbolic-ref', 'refs/heads/main-alias', 'refs/heads/main']);
    const made = await merge(repo, { message: 'merge upstreams' });
    expect(made).toMatchObject({ success: true, fastForward: false });
    await run(repo, ['config', '--unset-all', 'branch.main.remote']);
    await run(repo, ['config', 'branch.main.remote', '.']);
    await run(repo, ['config', '--unset', 'remote...fetch']);
    await run(repo, ['config', '--unset-all', 'branch.main.merge']);
    await run(repo, ['config', 'branch.main.merge', 'refs/heads/topic']);
    // With a single upstream, a ref a post-merge hook points at the merge commit does not count.
    await run(repo, ['reset', '-q', '--hard', base]);
    await writeFile(join(repo.workdir, 'g'), 'main again\n');
    await run(repo, ['add', 'g']);
    await run(repo, ['commit', '-q', '-m', 'main change again']);
    const hook = join(repo.workdir, '.git', 'hooks', 'post-merge');
    await writeFile(hook, '#!/bin/sh\ngit update-ref refs/heads/hooked HEAD\n', { mode: 0o755 });
    expect(await merge(repo, { message: 'merge topic' })).toMatchObject({
      success: true,
      fastForward: false,
    });
    expect(await run(repo, ['rev-parse', 'refs/heads/hooked'])).toBe(
      await run(repo, ['rev-parse', 'HEAD']),
    );
    // With several upstreams too: a ref the hook made after the merge is no sign of a
    // fast-forward.
    await run(repo, ['reset', '-q', '--hard', base]);
    await writeFile(join(repo.workdir, 'g'), 'main once more\n');
    await run(repo, ['add', 'g']);
    await run(repo, ['commit', '-q', '-m', 'main change once more']);
    await run(repo, ['config', '--add', 'branch.main.merge', 'refs/heads/first']);
    expect(await merge(repo, { message: 'merge upstreams with a hook' })).toMatchObject({
      success: true,
      fastForward: false,
    });
    await rm(hook);
    // A value that is a commit ID rather than a ref: Git merges that commit, and fast-forwards.
    // No ref names the commit here.
    const loose = (
      await raw(repo, ['commit-tree', `${tip}^{tree}`, '-p', base, '-m', 'no ref'])
    ).stdout.trim();
    await run(repo, ['reset', '-q', '--hard', base]);
    await run(repo, ['config', '--unset-all', 'branch.main.merge']);
    await run(repo, ['config', 'branch.main.merge', 'refs/heads/first']);
    await run(repo, ['config', '--add', 'branch.main.merge', loose]);
    expect(await merge(repo, {})).toEqual({ success: true, hash: loose, fastForward: true });
    // An upstream that the fetch refspec maps to an annotated tag: Git merges the commit it tags.
    const tagged = (
      await raw(repo, ['commit-tree', `${tip}^{tree}`, '-p', base, '-m', 'tagged'])
    ).stdout.trim();
    await run(repo, ['reset', '-q', '--hard', base]);
    await run(repo, ['tag', 'cached/base', base]);
    await run(repo, ['tag', '-a', '-m', 'annotated', 'cached/tip', tagged]);
    await run(repo, ['config', 'remote...fetch', '+refs/tags/*:refs/tags/cached/*']);
    await run(repo, ['config', '--unset-all', 'branch.main.merge']);
    await run(repo, ['config', 'branch.main.merge', 'refs/tags/base']);
    await run(repo, ['config', '--add', 'branch.main.merge', 'refs/tags/tip']);
    expect(await merge(repo, {})).toEqual({ success: true, hash: tagged, fastForward: true });
    await run(repo, ['config', '--unset', 'remote...fetch']);
    await run(repo, ['config', '--unset-all', 'branch.main.merge']);
    await run(repo, ['config', 'branch.main.merge', 'refs/heads/topic']);
    // @ts-expect-error: no options after an options object
    await expect(merge(repo, { abort: true }, {})).rejects.toThrow(GitArgumentError);
    // @ts-expect-error: no options after an options object
    await expect(mergeOnce(repo, {}, {})).rejects.toThrow(GitArgumentError);
  });

  it('status refuses an unknown untracked or ignored mode', async () => {
    const repo = await fresh();
    const untracked = { untracked: 'bogus' } as unknown as StatusOpts;
    await expect(status(repo, untracked)).rejects.toThrow(GitArgumentError);
    const empty = { untracked: '' } as unknown as StatusOpts;
    await expect(status(repo, empty)).rejects.toThrow(GitArgumentError);
    const ignored = { ignored: 'bogus' } as unknown as StatusOpts;
    await expect(status(repo, ignored)).rejects.toThrow(GitArgumentError);
    await expect(status(repo, { untracked: 'all', ignored: 'no' })).resolves.toBeDefined();
  });

  it('log limits commits to paths', async () => {
    const repo = await fresh();
    await writeFile(join(repo.workdir, 'g'), 'g\n');
    await run(repo, ['add', 'g']);
    await run(repo, ['commit', '-q', '-m', 'add g']);
    await writeFile(join(repo.workdir, 'f'), 'changed\n');
    await run(repo, ['commit', '-q', '-am', 'change f']);
    expect((await log(repo, { paths: ['g'] })).map((c) => c.subject)).toEqual(['add g']);
    expect((await log(repo, { paths: ['f'] })).map((c) => c.subject)).toEqual(['change f', 'base']);
  });

  it('a stash pop conflict names the conflict and has category conflict', async () => {
    const repo = await fresh();
    await writeFile(join(repo.workdir, 'f'), 'stashed\n');
    await run(repo, ['stash', '-q']);
    await writeFile(join(repo.workdir, 'f'), 'committed\n');
    await run(repo, ['commit', '-q', '-am', 'change f']);
    const error = await stashPop(repo).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).category).toBe('conflict');
    expect((error as GitError).message).toMatch(/^CONFLICT \(content\): Merge conflict in f/);
  });

  it('strict explains a string that is not an option tuple', () => {
    expect(() => commandArguments('log', ['--max-count=5' as never], true)).toThrow(
      `Expected an option tuple such as ['--max-count', '5'] or an operand such as { operand: 'main' }, got the string "--max-count=5"`,
    );
    expect(() => commandArguments('log', [{ operand: 1 } as never], true)).toThrow(
      'Expected a string operand, got number',
    );
    expect(() => commandArguments('log', [{ operand: 'a\0b' }], true)).toThrow(
      'Expected a string operand without NUL',
    );
  });
  it('push reports rejected refs', async () => {
    const origin = await fresh();
    const bare = join(tempDir, `bare-${counter}.git`);
    await run(origin, ['clone', '-q', '--bare', origin.workdir, bare]);
    const a = (await clone(git, bare, join(tempDir, `a-${counter}`))) as WorktreeRepo;
    const b = (await clone(git, bare, join(tempDir, `b-${counter}`))) as WorktreeRepo;
    await writeFile(join(a.workdir, 'f'), 'a\n');
    await run(a, ['commit', '-q', '-am', 'a']);
    await push(a);
    await writeFile(join(b.workdir, 'f'), 'b\n');
    await run(b, ['commit', '-q', '-am', 'b']);
    const error = await push(b).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(GitError);
    const rejected = (error as GitError).pushRejections();
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ ref: 'main', source: 'main', remote: false });
    expect(rejected[0]?.reason).toMatch(/^(fetch first|non-fast-forward)$/);
    expect((error as GitError).isPushRejected()).toBe(true);
    expect(new GitError('NonZeroExit', 'x', { stderr: 'fatal: x' }).isPushRejected()).toBe(false);
  });

  it('pull takes refspecs, refuses them with branch, and needs a remote for them', async () => {
    const origin = await fresh();
    const copy = (await clone(
      git,
      origin.workdir,
      join(tempDir, `copy-${counter}`),
    )) as WorktreeRepo;
    await writeFile(join(origin.workdir, 'f'), 'next\n');
    await run(origin, ['commit', '-q', '-am', 'next']);
    await pull(copy, { remote: 'origin', refspec: ['main'] });
    expect(await run(copy, ['log', '-1', '--format=%s'])).toBe('next');
    await expect(pull(copy, { refspec: 'main' } as never)).rejects.toThrow(GitArgumentError);
    await expect(
      pull(copy, { remote: 'origin', branch: 'main', refspec: 'main' } as never),
    ).rejects.toThrow(GitArgumentError);
  });

  it("pull with rebase 'no' merges whatever pull.rebase says; false leaves it to the config", async () => {
    async function diverged(): Promise<WorktreeRepo> {
      const origin = await fresh();
      const copy = (await clone(
        git,
        origin.workdir,
        join(tempDir, `copy-${counter}`),
      )) as WorktreeRepo;
      await writeFile(join(origin.workdir, 'f'), 'upstream\n');
      await run(origin, ['commit', '-q', '-am', 'upstream']);
      await writeFile(join(copy.workdir, 'g'), 'local\n');
      await run(copy, ['add', 'g']);
      await run(copy, ['commit', '-q', '-m', 'local']);
      return copy;
    }
    const parents = async (target: WorktreeRepo): Promise<number> =>
      (await run(target, ['log', '-1', '--format=%P'])).split(' ').length;

    // No pull.rebase or pull.ff: 'no' merges, where Git 2.34 and later refuse a bare pull.
    const plain = await diverged();
    await pull(plain, { remote: 'origin', branch: 'main', rebase: 'no' });
    expect(await parents(plain)).toBe(2);

    const merged = await diverged();
    await run(merged, ['config', 'pull.rebase', 'true']);
    await pull(merged, { remote: 'origin', branch: 'main', rebase: 'no' });
    expect(await parents(merged)).toBe(2);

    const rebased = await diverged();
    await run(rebased, ['config', 'pull.rebase', 'true']);
    await pull(rebased, { remote: 'origin', branch: 'main', rebase: false });
    expect(await parents(rebased)).toBe(1);
    expect(await run(rebased, ['log', '-2', '--format=%s'])).toBe('local\nupstream');
  });

  it('conflict paths pass to add() from a subdirectory with :(top,literal)', async () => {
    const repo = await fresh();
    // A conflicting path with glob characters, next to a modified file the glob would match.
    const name = 'f[1]';
    await writeFile(join(repo.workdir, name), 'base\n');
    await writeFile(join(repo.workdir, 'f1'), 'base\n');
    await run(repo, ['add', '--', ':(literal)f[1]', 'f1']);
    await run(repo, ['commit', '-q', '-m', 'files']);
    await run(repo, ['checkout', '-q', '-b', 'topic']);
    await writeFile(join(repo.workdir, name), 'topic\n');
    await run(repo, ['commit', '-q', '-am', 'topic']);
    await run(repo, ['checkout', '-q', 'main']);
    await writeFile(join(repo.workdir, name), 'main\n');
    await run(repo, ['commit', '-q', '-am', 'main']);
    const result = await merge(repo, 'topic');
    expect(result.conflicts).toEqual([name]);
    await writeFile(join(repo.workdir, name), 'resolved\n');
    await writeFile(join(repo.workdir, 'f1'), 'unrelated change\n');
    await mkdir(join(repo.workdir, 'sub'));
    const sub = await openRepo(git, join(repo.workdir, 'sub'));
    await add(
      sub,
      (result.conflicts ?? []).map((p) => `:(top,literal)${p}`),
    );
    expect(await run(repo, ['diff', '--name-only', '--diff-filter=U'])).toBe('');
    expect(await run(repo, ['diff', '--cached', '--name-only', '--', 'f1'])).toBe('');
  });

  it('pull with an empty refspec string needs a remote, as a refspec does', async () => {
    const origin = await fresh();
    const copy = (await clone(
      git,
      origin.workdir,
      join(tempDir, `copy-${counter}`),
    )) as WorktreeRepo;
    await writeFile(join(origin.workdir, 'f'), 'next\n');
    await run(origin, ['commit', '-q', '-am', 'next']);
    // Git would read a lone '' as the repository.
    await expect(pull(copy, { refspec: '' } as never)).rejects.toThrow(GitArgumentError);
    // With the remote, Git pulls the remote's HEAD.
    await pull(copy, { remote: 'origin', refspec: '' });
    expect(await run(copy, ['log', '-1', '--format=%s'])).toBe('next');
  });
});
