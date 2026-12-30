/**
 * The `'no'` value of light options, against real Git: each test turns the option on through
 * Git's configuration, checks that `false` (which passes nothing) leaves that default in effect,
 * and that `'no'` (which passes `--no-<option>`) overrides it.
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';

describe("light options with 'no'", () => {
  let tempDir: string;
  let env: Record<string, string>;
  let git: GitContext;
  let counter = 0;

  function sh(cwd: string, ...args: string[]): string {
    return execFileSync('git', args, {
      cwd,
      env: { ...process.env, ...env },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  }

  /** A failure of Git itself: the input passed the checks and Git ran. */
  async function failure(promise: Promise<unknown>): Promise<GitError> {
    const error = await promise.then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    expect(error).not.toBeInstanceOf(GitArgumentError);
    return error as GitError;
  }

  /** A repository on `main` with one commit of `f` (five lines). */
  async function fresh(name: string = 'repo'): Promise<WorktreeRepo> {
    counter += 1;
    const dir = join(tempDir, `${name}-${counter}`);
    await mkdir(dir);
    sh(dir, 'init', '-q');
    sh(dir, 'symbolic-ref', 'HEAD', 'refs/heads/main');
    await writeFile(join(dir, 'f'), '1\n2\n3\n4\n5\n');
    sh(dir, 'add', 'f');
    sh(dir, 'commit', '-q', '-m', 'base');
    return tg.openRepo(git, dir) as Promise<WorktreeRepo>;
  }

  /** `side` changes the first line of f, `main` adds g: the two branches diverge. */
  async function diverged(): Promise<WorktreeRepo> {
    const repo = await fresh();
    const dir = repo.workdir;
    sh(dir, 'switch', '-q', '-c', 'side');
    await writeFile(join(dir, 'f'), 'one\n2\n3\n4\n5\n');
    sh(dir, 'commit', '-q', '-am', 'side');
    sh(dir, 'switch', '-q', 'main');
    await writeFile(join(dir, 'g'), 'g\n');
    sh(dir, 'add', 'g');
    sh(dir, 'commit', '-q', '-m', 'main');
    return repo;
  }

  /** A bare remote with `main` and `gone`, cloned to `origin` of the returned repository. */
  async function cloned(): Promise<{ repo: WorktreeRepo; remote: string }> {
    const source = await fresh('source');
    sh(source.workdir, 'branch', 'gone');
    counter += 1;
    const remote = join(tempDir, `remote-${counter}.git`);
    sh(tempDir, 'clone', '-q', '--bare', source.workdir, remote);
    const dir = join(tempDir, `clone-${counter}`);
    sh(tempDir, 'clone', '-q', remote, dir);
    return { repo: (await tg.openRepo(git, dir)) as WorktreeRepo, remote };
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-no-values-'));
    env = {
      HOME: tempDir,
      XDG_CONFIG_HOME: join(tempDir, 'xdg'),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    await writeFile(
      join(tempDir, '.gitconfig'),
      // safe.directory: the add test hands a repository to another user (Git 2.36 and 2.37
      // ignore it with -c).
      '[protocol "file"]\n\tallow = always\n[maintenance]\n\tauto = false\n[gc]\n\tauto = 0\n[safe]\n\tdirectory = *\n',
    );
    git = { runtime: createNodeAdapters(), env };
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('fetch and pull: prune, pruneTags', async () => {
    const { repo, remote } = await cloned();
    const dir = repo.workdir;
    sh(dir, 'config', 'fetch.prune', 'true');
    sh(remote, 'branch', '-D', 'gone');
    const tracking = (): string => sh(dir, 'for-each-ref', '--format=%(refname)', 'refs/remotes/');
    await tg.fetch(repo, { remote: 'origin', prune: 'no' });
    expect(tracking()).toContain('refs/remotes/origin/gone');
    await tg.pull(repo, { remote: 'origin', prune: 'no' });
    expect(tracking()).toContain('refs/remotes/origin/gone');
    await tg.pull(repo, { remote: 'origin', prune: false });
    expect(tracking()).not.toContain('refs/remotes/origin/gone');

    sh(dir, 'config', 'fetch.pruneTags', 'true');
    sh(dir, 'tag', 'local-only');
    await tg.fetch(repo, { remote: 'origin', pruneTags: 'no' });
    expect(sh(dir, 'tag')).toContain('local-only');
    await tg.fetch(repo, { remote: 'origin', pruneTags: false });
    expect(sh(dir, 'tag')).not.toContain('local-only');
  });

  it('fetch: writeCommitGraph', async () => {
    const { repo, remote } = await cloned();
    const dir = repo.workdir;
    sh(dir, 'config', 'fetch.writeCommitGraph', 'true');
    const graph = (): boolean =>
      existsSync(join(dir, '.git', 'objects', 'info', 'commit-graph')) ||
      existsSync(join(dir, '.git', 'objects', 'info', 'commit-graphs'));
    const pushNew = (message: string): void => {
      sh(
        remote,
        'update-ref',
        'refs/heads/main',
        sh(remote, 'commit-tree', '-m', message, '-p', 'main', 'main^{tree}'),
      );
    };
    pushNew('one');
    await tg.fetch(repo, { remote: 'origin', writeCommitGraph: 'no' });
    expect(graph()).toBe(false);
    pushNew('two');
    await tg.fetch(repo, { remote: 'origin', writeCommitGraph: false });
    expect(graph()).toBe(true);
  });

  it('merge and pull: autostash, verifySignatures, log', async () => {
    // A local change to the fifth line of f, which the merge of side (first line) touches.
    const dirty = async (repo: WorktreeRepo): Promise<void> => {
      await writeFile(join(repo.workdir, 'f'), '1\n2\n3\n4\nfive\n');
    };
    const merged = (repo: WorktreeRepo): number =>
      sh(repo.workdir, 'log', '-1', '--format=%P').split(' ').length;

    // merge --autostash and merge.autoStash need Git 2.27.
    if (gitAtLeast(2, 27)) {
      const a = await diverged();
      sh(a.workdir, 'config', 'merge.autoStash', 'true');
      await dirty(a);
      await failure(tg.merge(a, 'side', { autostash: 'no' }));
      await failure(tg.pull(a, { remote: '.', branch: 'side', rebase: 'no', autostash: 'no' }));
      await tg.merge(a, 'side', { autostash: false });
      expect(merged(a)).toBe(2);
      expect(await readFile(join(a.workdir, 'f'), 'utf8')).toBe('one\n2\n3\n4\nfive\n');
    }

    const b = await diverged();
    sh(b.workdir, 'config', 'merge.verifySignatures', 'true');
    await failure(tg.merge(b, 'side', { verifySignatures: false }));
    await failure(
      tg.pull(b, { remote: '.', branch: 'side', rebase: 'no', verifySignatures: false }),
    );
    await tg.pull(b, { remote: '.', branch: 'side', rebase: 'no', verifySignatures: 'no' });
    expect(merged(b)).toBe(2);
    sh(b.workdir, 'reset', '-q', '--hard', 'HEAD^');
    await tg.merge(b, 'side', { verifySignatures: 'no' });
    expect(merged(b)).toBe(2);

    const c = await diverged();
    sh(c.workdir, 'config', 'merge.log', 'true');
    const body = (): string => sh(c.workdir, 'log', '-1', '--format=%b');
    await tg.merge(c, 'side', { log: 'no' });
    expect(body()).toBe('');
    sh(c.workdir, 'reset', '-q', '--hard', 'HEAD^');
    await tg.merge(c, 'side', { log: false });
    expect(body()).toContain('side');
    sh(c.workdir, 'reset', '-q', '--hard', 'HEAD^');
    await tg.pull(c, { remote: '.', branch: 'side', rebase: 'no', log: 'no' });
    expect(body()).toBe('');
  });

  it('push: followTags, forceIfIncludes, signed', async () => {
    const { repo, remote } = await cloned();
    const dir = repo.workdir;
    sh(dir, 'config', 'push.followTags', 'true');
    sh(dir, 'commit', '-q', '--allow-empty', '-m', 'tagged');
    sh(dir, 'tag', '-a', '-m', 'v1', 'v1');
    await tg.push(repo, { remote: 'origin', refspec: 'main', followTags: 'no' });
    expect(sh(remote, 'tag')).toBe('');
    sh(dir, 'commit', '-q', '--allow-empty', '-m', 'next');
    await tg.push(repo, { remote: 'origin', refspec: 'main', followTags: false });
    expect(sh(remote, 'tag')).toBe('v1');

    // --force-if-includes and push.useForceIfIncludes need Git 2.30.
    if (gitAtLeast(2, 30)) {
      // Another clone pushes; this one fetches without integrating and force-pushes with a lease.
      const other = join(tempDir, `other-${counter}`);
      sh(tempDir, 'clone', '-q', remote, other);
      sh(other, 'commit', '-q', '--allow-empty', '-m', 'other');
      sh(other, 'push', '-q', 'origin', 'main');
      sh(dir, 'config', 'push.useForceIfIncludes', 'true');
      sh(dir, 'fetch', '-q', 'origin');
      sh(dir, 'commit', '-q', '--allow-empty', '-m', 'local');
      await failure(
        tg.push(repo, {
          remote: 'origin',
          refspec: 'main',
          forceWithLease: true,
          forceIfIncludes: false,
        }),
      );
      await tg.push(repo, {
        remote: 'origin',
        refspec: 'main',
        forceWithLease: true,
        forceIfIncludes: 'no',
      });
      expect(sh(remote, 'log', '-1', '--format=%s', 'main')).toBe('local');
    }

    // The file transport does not accept signed pushes, so push.gpgSign=true fails.
    sh(dir, 'config', 'push.gpgSign', 'true');
    sh(dir, 'commit', '-q', '--allow-empty', '-m', 'unsigned');
    await failure(tg.push(repo, { remote: 'origin', refspec: 'main', signed: false }));
    await tg.push(repo, { remote: 'origin', refspec: 'main', signed: 'no' });
    expect(sh(remote, 'log', '-1', '--format=%s', 'main')).toBe('unsigned');
  });

  it('branchCreate and switch: track', async () => {
    const { repo } = await cloned();
    const dir = repo.workdir;
    sh(dir, 'config', 'branch.autoSetupMerge', 'always');
    const upstream = (branch: string): string => {
      try {
        return sh(dir, 'config', `branch.${branch}.merge`);
      } catch {
        return '';
      }
    };
    await tg.branchCreate(repo, 'a', { startPoint: 'origin/main', track: 'no' });
    expect(upstream('a')).toBe('');
    await tg.branchCreate(repo, 'b', { startPoint: 'origin/main', track: false });
    expect(upstream('b')).toBe('refs/heads/main');
    await tg.switch(repo, 'c', { create: true, startPoint: 'origin/main', track: 'no' });
    expect(upstream('c')).toBe('');
    await tg.switch(repo, 'd', { create: true, startPoint: 'origin/main', track: false });
    expect(upstream('d')).toBe('refs/heads/main');
  });

  it('switch and reset: recurseSubmodules', async () => {
    const sub = await fresh('sub');
    const parent = await fresh('parent');
    const dir = parent.workdir;
    sh(dir, 'submodule', '--quiet', 'add', sub.workdir, 'sub');
    sh(dir, 'commit', '-q', '-m', 'add sub');
    const first = sh(join(dir, 'sub'), 'rev-parse', 'HEAD');
    sh(sub.workdir, 'commit', '-q', '--allow-empty', '-m', 'sub next');
    sh(join(dir, 'sub'), 'pull', '-q', 'origin', 'main');
    sh(dir, 'switch', '-q', '-c', 'next');
    sh(dir, 'commit', '-q', '-am', 'sub next');
    const next = sh(join(dir, 'sub'), 'rev-parse', 'HEAD');
    sh(dir, 'config', 'submodule.recurse', 'true');
    const subHead = (): string => sh(join(dir, 'sub'), 'rev-parse', 'HEAD');

    await tg.switch(parent, 'main', { recurseSubmodules: 'no' });
    expect(subHead()).toBe(next);
    sh(dir, 'switch', '-q', '--no-recurse-submodules', 'next');
    await tg.switch(parent, 'main', { recurseSubmodules: false });
    expect(subHead()).toBe(first);

    await tg.reset(parent, 'next', { mode: 'hard', recurseSubmodules: 'no' });
    expect(subHead()).toBe(first);
    await tg.reset(parent, 'next', { mode: 'hard', recurseSubmodules: false });
    expect(subHead()).toBe(next);
  });

  it.runIf(gitAtLeast(2, 41))('rebase: rebaseMerges', async () => {
    const repo = await diverged();
    const dir = repo.workdir;
    // topic: a merge commit on top of side, rebased onto main.
    sh(dir, 'switch', '-q', '-c', 'topic', 'side~1');
    sh(dir, 'merge', '-q', '--no-ff', '-m', 'merge side', 'side');
    sh(dir, 'config', 'rebase.rebaseMerges', 'true');
    const merges = (): string => sh(dir, 'log', '--merges', '--format=%s', 'main..topic');
    await tg.rebase(repo, { upstream: 'main', rebaseMerges: false });
    expect(merges()).toBe('merge side');
    await tg.rebase(repo, { upstream: 'main', rebaseMerges: 'no', forceRebase: true });
    expect(merges()).toBe('');
    // --no-rebase-merges goes with the apply backend.
    await tg.rebase(repo, { upstream: 'side', apply: true, rebaseMerges: 'no' });
  });

  it('commit: verbose', async () => {
    const repo = await fresh();
    const dir = repo.workdir;
    sh(dir, 'config', 'commit.verbose', 'true');
    const template = join(tempDir, `template-${counter}`);
    const editor = join(tempDir, `editor-${counter}.sh`);
    // Git runs the editor through sh, which reads a backslash as an escape: give it '/' paths.
    const posix = (path: string): string => path.replaceAll('\\', '/');
    await writeFile(editor, `#!/bin/sh\ncp "$1" '${posix(template)}'\necho message > "$1"\n`);
    await chmod(editor, 0o755);
    await writeFile(join(dir, 'f'), 'changed\n');
    // The editor comes from the per-call env.
    const callEnv = { GIT_EDITOR: posix(editor) };
    await tg.commit(repo, { all: true, verbose: 'no', env: callEnv });
    expect(await readFile(template, 'utf8')).not.toContain('diff --git');
    await writeFile(join(dir, 'f'), 'again\n');
    await tg.commit(repo, { all: true, verbose: false, env: callEnv });
    expect(await readFile(template, 'utf8')).toContain('diff --git');
  });

  // Git reports the stash count in porcelain v2 from 2.35.
  it.runIf(gitAtLeast(2, 35))('status: showStash', async () => {
    const repo = await fresh();
    await writeFile(join(repo.workdir, 'f'), 'stashed\n');
    sh(repo.workdir, 'stash', '-q');
    sh(repo.workdir, 'config', 'status.showStash', 'true');
    expect((await tg.status(repo, { showStash: false })).stash).toBe(1);
    expect((await tg.status(repo, { showStash: 'no' })).stash).toBeUndefined();
  });

  it('show: useMailmap', async () => {
    const repo = await fresh();
    await writeFile(join(repo.workdir, '.mailmap'), 'Mapped Name <test@example.com>\n');
    // log.mailmap is on by default; set it for clarity.
    sh(repo.workdir, 'config', 'log.mailmap', 'true');
    expect(await tg.show(repo, 'HEAD', { useMailmap: false })).toContain('Author: Mapped Name');
    expect(await tg.show(repo, 'HEAD', { useMailmap: 'no' })).toContain('Author: Test');
  });

  it('commit, merge, pull, cherryPick, revert and rebase: gpgSign', async () => {
    // commit.gpgSign=true with a signing program that always fails: a signed commit fails.
    const signing = (repo: WorktreeRepo): void => {
      sh(repo.workdir, 'config', 'commit.gpgSign', 'true');
      sh(repo.workdir, 'config', 'gpg.program', 'false');
    };
    const head = (repo: WorktreeRepo): string => sh(repo.workdir, 'log', '-1', '--format=%s');

    const a = await diverged();
    signing(a);
    await failure(tg.merge(a, 'side', { gpgSign: false }));
    sh(a.workdir, 'merge', '--abort');
    await tg.merge(a, 'side', { gpgSign: 'no' });
    // Before Git 2.28 only a merge into master leaves out "into <branch>".
    expect(head(a)).toBe(
      gitAtLeast(2, 28) ? "Merge branch 'side'" : "Merge branch 'side' into main",
    );
    sh(a.workdir, 'reset', '-q', '--hard', 'HEAD^');
    await failure(tg.pull(a, { remote: '.', branch: 'side', rebase: 'no', gpgSign: false }));
    sh(a.workdir, 'merge', '--abort');
    await tg.pull(a, { remote: '.', branch: 'side', rebase: 'no', gpgSign: 'no' });
    expect(sh(a.workdir, 'log', '-1', '--format=%P').split(' ')).toHaveLength(2);

    const d = await diverged();
    signing(d);
    await failure(tg.commit(d, { message: 'signed', allowEmpty: true, gpgSign: false }));
    await tg.commit(d, { message: 'unsigned', allowEmpty: true, gpgSign: 'no' });
    expect(head(d)).toBe('unsigned');

    const b = await diverged();
    signing(b);
    await failure(tg.cherryPick(b, 'side', { gpgSign: false }));
    sh(b.workdir, 'cherry-pick', '--abort');
    await tg.cherryPick(b, 'side', { gpgSign: 'no' });
    expect(head(b)).toBe('side');
    await failure(tg.revert(b, 'HEAD', { gpgSign: false }));
    sh(b.workdir, 'reset', '-q', '--hard');
    await tg.revert(b, 'HEAD', { gpgSign: 'no' });
    expect(head(b)).toBe('Revert "side"');

    // rebase --no-gpg-sign overrides commit.gpgSign from Git 2.27.
    if (gitAtLeast(2, 27)) {
      const c = await diverged();
      signing(c);
      sh(c.workdir, 'switch', '-q', 'side');
      await failure(tg.rebase(c, { upstream: 'main', gpgSign: false }));
      sh(c.workdir, 'rebase', '--abort');
      await tg.rebase(c, { upstream: 'main', gpgSign: 'no' });
      expect(sh(c.workdir, 'log', '-2', '--format=%s')).toBe('side\nmain');
    }
  });

  it('checkout and worktreeAdd: track', async () => {
    const { repo } = await cloned();
    const dir = repo.workdir;
    sh(dir, 'config', 'branch.autoSetupMerge', 'always');
    const upstream = (branch: string): string => {
      try {
        return sh(dir, 'config', `branch.${branch}.merge`);
      } catch {
        return '';
      }
    };
    await tg.checkout(repo, 'a', { createBranch: true, startPoint: 'origin/main', track: 'no' });
    expect(upstream('a')).toBe('');
    await tg.checkout(repo, 'b', { createBranch: true, startPoint: 'origin/main', track: false });
    expect(upstream('b')).toBe('refs/heads/main');
    await tg.worktreeAdd(repo, join(tempDir, `wt-c-${counter}`), {
      branch: 'c',
      commitish: 'origin/main',
      track: 'no',
    });
    expect(upstream('c')).toBe('');
    await tg.worktreeAdd(repo, join(tempDir, `wt-d-${counter}`), {
      branch: 'd',
      commitish: 'origin/main',
      track: false,
    });
    expect(upstream('d')).toBe('refs/heads/main');
  });

  // An unreadable file makes `add` fail; root reads every file, so as root Git runs as nobody.
  const root = process.getuid?.() === 0;
  const setpriv = root && existsSync('/usr/bin/setpriv');
  it.runIf(process.platform !== 'win32' && (!root || setpriv))('add: ignoreErrors', async () => {
    const repo = await fresh();
    const dir = repo.workdir;
    sh(dir, 'config', 'add.ignoreErrors', 'true');
    await writeFile(join(dir, 'a'), 'a\n');
    await writeFile(join(dir, 'b'), 'b\n');
    await chmod(join(dir, 'b'), 0o000);
    let context = git;
    if (root) {
      const wrapper = join(tempDir, `bin-${counter}`);
      await mkdir(wrapper);
      const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
      await writeFile(
        join(wrapper, 'git'),
        `#!/bin/sh\nexec /usr/bin/setpriv --reuid=65534 --regid=65534 --clear-groups '${real}' "$@"\n`,
      );
      await chmod(join(wrapper, 'git'), 0o755);
      // Only this repository changes owner; the shared directory (also HOME) just becomes
      // readable for the other user.
      await chmod(tempDir, 0o755);
      execFileSync('chown', ['-R', '65534:65534', dir]);
      context = { ...git, pathPrefix: [wrapper] };
    }
    const asUser = (await tg.openRepo(context, dir)) as WorktreeRepo;
    await failure(tg.add(asUser, ['a', 'b'], { ignoreErrors: 'no' }));
    expect(sh(dir, 'ls-files')).toBe('f');
    // add.ignoreErrors adds what it can and still exits 1.
    await failure(tg.add(asUser, ['a', 'b'], { ignoreErrors: false }));
    expect(sh(dir, 'ls-files').split('\n')).toEqual(['a', 'f']);
  });
});
