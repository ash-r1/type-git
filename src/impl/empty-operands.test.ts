/**
 * Empty revision operands and option values in the convenience APIs.
 *
 * These values used to be dropped by truthiness checks, so `reset(repo, '')` ran `git reset` and
 * unstaged changes, while Git itself rejects `git reset ''` in every repository. Each case checks
 * three things: native Git rejects the faithful argv, the API refuses the call before spawning, and
 * the repository state is unchanged. One representative per field suffices because Git's verdict
 * depends only on the value being empty; option-like values are covered by operand-injection tests.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';

describe('convenience APIs keep empty revisions and option values', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;

  const native = (args: readonly string[]) =>
    spawnSync('git', ['-C', repo.workdir, ...args], {
      env,
      input: '',
      encoding: 'utf8',
      timeout: 10000,
    });

  /** Index, worktree, HEAD, branches and stashes: everything the refused calls could change. */
  const snapshot = () =>
    [
      ['status', '--porcelain=v2', '--branch'],
      ['rev-parse', 'HEAD'],
      ['for-each-ref', '--format=%(refname) %(objectname)'],
      ['diff', '--no-color'],
    ].map((args) => native(args).stdout);

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-empty-operands-'));
    env = {
      PATH: process.env.PATH ?? '',
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_COUNT: '0',
      LC_ALL: 'C',
      // An editor would mean a dropped -m; fail fast instead of waiting.
      GIT_EDITOR: 'false',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    const git = createContext({
      home: root,
      inheritEnv: false,
      env,
    });
    repo = await initRepo(git, join(root, 'repo'));
    await writeFile(join(repo.workdir, 'tracked'), 'one\n');
    await tg.add(repo, 'tracked');
    await tg.commit(repo, { message: 'one' });
    await writeFile(join(repo.workdir, 'tracked'), 'two\n');
    await tg.commit(repo, { message: 'two', all: true });
    // A staged change and a separate worktree change, so reset/restore/checkout would show.
    await writeFile(join(repo.workdir, 'tracked'), 'staged\n');
    await tg.add(repo, 'tracked');
    await writeFile(join(repo.workdir, 'tracked'), 'worktree\n');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const empty: string = '';

  const cases: readonly [string, (r: WorktreeRepo) => Promise<unknown>, readonly string[]][] = [
    // `empty` is typed as string: the literal '' is already a type error for these operands.
    ['reset target', (r) => tg.reset(r, empty), ['reset', '', '--']],
    [
      'reset target with a mode',
      (r) => tg.reset(r, empty, { mode: 'hard' }),
      ['reset', '--hard', '', '--'],
    ],
    ['diff target', (r) => tg.diff(r, empty), ['diff', '']],
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    ['log ref', (r) => tg.log(r, { ref: '' }), ['log', '']],
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    ['show object', (r) => tg.show(r, ''), ['show', '--no-color', '']],
    [
      'show object with a format',
      // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
      (r) => tg.show(r, '', { format: '%H' }),
      ['show', '--format=%H', ''],
    ],
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    ['merge branch', (r) => tg.merge(r, ''), ['merge', '']],
    [
      'merge branch with squash',
      // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
      (r) => tg.merge(r, '', { squash: true }),
      ['merge', '--squash', ''],
    ],
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    ['branch delete name', (r) => tg.branchDelete(r, ''), ['branch', '-d', '']],
    [
      'branch force delete name',
      // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
      (r) => tg.branchDelete(r, '', { force: true }),
      ['branch', '-D', ''],
    ],
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    ['branchDeleteEx name', (r) => tg.branchDeleteEx(r, ''), ['branch', '-d', '']],
    [
      'remote-tracking branch delete name',
      // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
      (r) => tg.branchDelete(r, '', { remote: true }),
      ['branch', '-r', '-d', ''],
    ],
    [
      'branch rename old name',
      // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
      (r) => tg.branchRename(r, '', 'renamed'),
      ['branch', '-m', '', 'renamed'],
    ],
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    ['branch copy old name', (r) => tg.branchCopy(r, '', 'copied'), ['branch', '-c', '', 'copied']],
    [
      'branch upstream',
      // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
      (r) => tg.branchSetUpstream(r, 'main', ''),
      ['branch', '--set-upstream-to=', 'main'],
    ],
    ['rebase upstream', (r) => tg.rebase(r, { upstream: '' }), ['rebase', '']],
    [
      'rebase onto',
      (r) => tg.rebase(r, { onto: '', upstream: 'HEAD' }),
      ['rebase', '--onto', '', 'HEAD'],
    ],
    [
      'restore source',
      (r) => tg.restore(r, 'tracked', { source: '' }),
      ['restore', '--source', '', '--', 'tracked'],
    ],
    [
      'path checkout source',
      (r) => tg.checkout(r, ['tracked'], { source: '' }),
      ['checkout', '', '--', 'tracked'],
    ],
    [
      'switch start point',
      (r) => tg.switch(r, 'created', { create: true, startPoint: '' }),
      ['switch', '-c', 'created', ''],
    ],
    [
      'branch start point',
      (r) => tg.branchCreate(r, 'created', { startPoint: '' }),
      ['branch', 'created', ''],
    ],
    [
      'checkout start point',
      (r) => tg.checkout(r, 'created', { createBranch: true, startPoint: '' }),
      ['checkout', '-b', 'created', ''],
    ],
    [
      'commit fixup',
      // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
      (r) => tg.commit(r, { fixup: '', allowEmpty: true }),
      ['commit', '--allow-empty', '--fixup', ''],
    ],
    [
      'commit squash',
      (r) => tg.commit(r, { squash: '', allowEmpty: true }),
      ['commit', '--allow-empty', '--squash', ''],
    ],
    [
      'commit reuseMessage',
      (r) => tg.commit(r, { reuseMessage: '', allowEmpty: true }),
      ['commit', '--allow-empty', '--reuse-message', ''],
    ],
    [
      'commit file',
      (r) => tg.commit(r, { file: '', allowEmpty: true }),
      ['commit', '--allow-empty', '--file', ''],
    ],
    [
      'commit date',
      // @ts-expect-error -- the literal empty date is refused in the types too.
      (r) => tg.commit(r, { message: 'm', allowEmpty: true, date: '' }),
      ['commit', '-m', 'm', '--allow-empty', '--date', ''],
    ],
    ['tag commit', (r) => tg.tagCreate(r, 't-empty', { commit: '' }), ['tag', 't-empty', '']],
    [
      'worktree commitish',
      (r) => tg.worktreeAdd(r, '../wt-empty', { commitish: '' }),
      ['worktree', 'add', '../wt-empty', ''],
    ],
    [
      'worktree prune expire',
      (r) => tg.worktreePrune(r, { expire: '' }),
      ['worktree', 'prune', '--expire='],
    ],
    ['pull remote', (r) => tg.pull(r, { remote: '' }), ['pull', '']],
    ['lfs ls-files ref', (r) => tg.lfsLsFiles(r, { ref: '' }), ['lfs', 'ls-files', '']],
    ['rev-list count ref', (r) => tg.revListCount(r, ''), ['rev-list', '--count', '']],
    [
      'remote set-head branch',
      (r) => tg.remoteSetHead(r, 'origin', ''),
      ['remote', 'set-head', 'origin', ''],
    ],
    [
      'submodule branch',
      (r) => tg.submoduleAdd(r, '../sub', 'sub', { branch: '' }),
      ['submodule', 'add', '-b', '', '../sub', 'sub'],
    ],
    [
      'submodule name',
      (r) => tg.submoduleAdd(r, '../sub', 'sub', { name: '' }),
      ['submodule', 'add', '--name', '', '../sub', 'sub'],
    ],
    [
      'submodule reference',
      (r) => tg.submoduleAdd(r, '../sub', 'sub', { reference: '' }),
      ['submodule', 'add', '--reference', '', '../sub', 'sub'],
    ],
    ['merge strategy', (r) => tg.merge(r, 'HEAD', { strategy: '' }), ['merge', '-s', '', 'HEAD']],
    ['pull strategy', (r) => tg.pull(r, { strategy: '' }), ['pull', '--strategy=']],
    [
      'rebase strategy',
      (r) => tg.rebase(r, { strategy: '', upstream: 'HEAD' }),
      ['rebase', '--strategy', '', 'HEAD'],
    ],
    [
      'cherry-pick strategy',
      (r) => tg.cherryPick(r, 'HEAD', { strategy: '' }),
      ['cherry-pick', '--strategy', '', 'HEAD'],
    ],
    [
      'revert strategy',
      (r) => tg.revert(r, 'HEAD', { strategy: '' }),
      ['revert', '--strategy', '', 'HEAD'],
    ],
    [
      'submodule update filter',
      (r) => tg.submoduleUpdate(r, { init: true, filter: '' }),
      ['submodule', 'update', '--init', '--filter='],
    ],
    ['ls-remote sort', (r) => tg.lsRemote(r, '.', { sort: '' }), ['ls-remote', '--sort', '', '.']],
    ['tag sort', (r) => tg.tagList(r, { sort: '' }), ['tag', '-l', '--sort=']],
    ...(['contains', 'noContains', 'merged', 'noMerged', 'pointsAt'] as const).flatMap(
      (key): [string, (r: WorktreeRepo) => Promise<unknown>, readonly string[]][] => {
        const flag = `--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}=`;
        return [
          [`branch ${key}`, (r) => tg.branchList(r, { [key]: '' }), ['branch', flag]],
          [`tag ${key}`, (r) => tg.tagList(r, { [key]: '' }), ['tag', '-l', flag]],
        ];
      },
    ),
  ];

  for (const [label, call, faithful] of cases) {
    it(`refuses an empty ${label} that Git rejects, without touching the repository`, async () => {
      const before = snapshot();
      const result = native(faithful);
      // Git exits 128 for each today; any failure is enough to show the word is never accepted.
      expect(result.status, JSON.stringify(faithful)).not.toBe(0);
      expect(snapshot()).toEqual(before);
      await expect(call(repo)).rejects.toBeInstanceOf(GitArgumentError);
      expect(snapshot()).toEqual(before);
    });
  }

  it('keeps the legacy merge control call with an empty branch', async () => {
    // merge(repo, '', { abort: true }) runs `git merge --abort` before the branch is checked, so
    // Git (not the empty-branch check) reports that no merge is in progress.
    // @ts-expect-error -- the empty literal is a type error; this checks the runtime refusal
    const error = await tg.merge(repo, '', { abort: true }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect(error).not.toBeInstanceOf(GitArgumentError);
    expect((error as GitError).message).toMatch(/MERGE_HEAD|no merge to abort/i);
  });

  it('still emits nonempty revisions and option values', async () => {
    const before = snapshot();
    await tg.restore(repo, 'tracked', { source: 'HEAD', worktree: true });
    expect(native(['diff', '--no-color']).stdout).toContain('+two');
    await writeFile(join(repo.workdir, 'tracked'), 'worktree\n');
    expect(snapshot()).toEqual(before);
    const commits = await tg.log(repo, { ref: 'HEAD~1' });
    expect(commits.map((c) => c.subject)).toEqual(['one']);
    const diff = await tg.diff(repo, 'HEAD~1', { paths: ['tracked'] });
    expect('raw' in diff && diff.raw).toContain('+worktree');
  });

  it('forwards empty values that Git accepts with a meaning of their own', async () => {
    native(['tag', 'v-empty']);
    try {
      // `git tag -l ''` lists no tags, unlike `git tag -l`.
      expect(native(['tag', '-l', '']).stdout).toBe('');
      expect(await tg.tagList(repo, { pattern: '' })).toEqual([]);
      // `git log --since=` means "since now": a commit dated in the past is not listed.
      const old = spawnSync(
        'git',
        ['-C', repo.workdir, 'commit-tree', 'HEAD^{tree}', '-m', 'old'],
        {
          env: { ...env, GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z' },
          encoding: 'utf8',
        },
      ).stdout.trim();
      expect(native(['log', '--since=', '--format=%H', old]).stdout).toBe('');
      expect((await tg.log(repo, { ref: old })).map((c) => c.hash)).toEqual([old]);
      expect(await tg.log(repo, { ref: old, since: '' })).toEqual([]);
      // `git show --format=` prints no commit header.
      const shown = await tg.show(repo, 'HEAD', { format: '' });
      expect(shown).toBe(native(['show', '--format=', 'HEAD']).stdout);
      expect(shown).not.toContain('Author:');
      // `git pull self ''` merges the remote's HEAD, while `git pull self` needs a configured
      // branch for a remote that is not the upstream.
      native(['remote', 'add', 'self', '.']);
      expect(native(['pull', 'self']).status).not.toBe(0);
      await expect(tg.pull(repo, { remote: 'self', branch: '' })).resolves.toBeUndefined();
      // `git branch --set-upstream-to=<upstream> ''` sets the current branch's upstream.
      native(['branch', 'upstream-base']);
      expect(native(['branch', '--set-upstream-to=upstream-base', '']).status).toBe(0);
      native(['branch', '--unset-upstream']);
      await expect(tg.branchSetUpstream(repo, '', 'upstream-base')).resolves.toBeUndefined();
      expect(native(['rev-parse', '--abbrev-ref', '@{upstream}']).stdout.trim()).toBe(
        'upstream-base',
      );
      native(['branch', '--unset-upstream']);
      native(['branch', '-D', 'upstream-base']);
      // `git remote add -t ''` writes the refspec for an empty branch name, which later Git
      // commands then refuse as invalid.
      await tg.remoteAdd(repo, 'empty-track', '.', { track: '' });
      expect(native(['config', '--get-all', 'remote.empty-track.fetch']).stdout.trim()).toBe(
        '+refs/heads/:refs/remotes/empty-track/',
      );
    } finally {
      native(['tag', '-d', 'v-empty']);
      // The invalid refspec makes `git remote remove` fail, so drop the section directly.
      native(['config', '--remove-section', 'remote.empty-track']);
      native(['remote', 'remove', 'self']);
      native(['update-ref', '-d', 'refs/remotes/self/HEAD']);
    }
    expect(native(['status', '--porcelain']).status).toBe(0);
    expect(native(['remote']).stdout).toBe('');
  });

  it('forwards empty values that Git itself refuses or reads as now', async () => {
    const git = createContext({ home: root, inheritEnv: false, env });
    // `git log --until=` means "until now", the same as leaving it out for past commits.
    expect(native(['log', '--until=', '--format=%H']).stdout).toBe(
      native(['log', '--format=%H']).stdout,
    );
    expect((await tg.log(repo, { until: '' })).map((c) => c.hash)).toEqual(
      (await tg.log(repo)).map((c) => c.hash),
    );
    // `git clone '' <dir>` and `git clone <url> ''` fail before writing anything (the wording of
    // the first message differs between Git releases).
    const target = join(root, 'clone-empty-url');
    const error = await tg.clone(git, '', target).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect(error).not.toBeInstanceOf(GitArgumentError);
    expect(existsSync(target)).toBe(false);
    await expect(tg.clone(git, repo.workdir, '')).rejects.toThrow(
      /could not create work tree dir ''/,
    );
  });

  it('forwards an empty merge message, which Git refuses for a merge commit', async () => {
    const head = native(['rev-parse', 'HEAD']).stdout;
    native(['stash', 'push', '-q']);
    // Two empty commits on HEAD, one on each side, so the merge needs a merge commit.
    const side = native(['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'side']).stdout.trim();
    native(['branch', 'empty-merge', side]);
    native(['commit', '-q', '--allow-empty', '-m', 'main side']);
    try {
      await expect(tg.merge(repo, 'empty-merge', { message: '', ff: false })).rejects.toThrow(
        /Empty commit message/,
      );
    } finally {
      native(['merge', '--abort']);
      native(['reset', '-q', '--hard', head.trim()]);
      native(['branch', '-D', 'empty-merge']);
      native(['stash', 'pop', '-q', '--index']);
    }
  });

  it('forwards an empty init template and refuses an empty initial branch', async () => {
    const git = createContext({ home: root, inheritEnv: false, env });
    // `git init --template=` copies no templates, so no description file appears.
    const plain = await initRepo(git, join(root, 'init-template'), { template: '' });
    expect(spawnSync('git', ['-C', plain.workdir, 'rev-parse', '--git-dir']).status).toBe(0);
    expect(existsSync(join(plain.workdir, '.git', 'description'))).toBe(false);
    expect(
      spawnSync('git', ['init', '--initial-branch', '', join(root, 'init-native')]).status,
    ).not.toBe(0);
    await expect(
      initRepo(git, join(root, 'init-branch'), { initialBranch: '' }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    expect(existsSync(join(root, 'init-branch'))).toBe(false);
  });

  it('forwards an empty commit message instead of opening an editor', async () => {
    // Without allowEmptyMessage, Git aborts on the empty message itself.
    await expect(tg.commit(repo, { message: '', allowEmpty: true })).rejects.toThrow(
      /empty commit message/,
    );
    const native0 = native(['rev-parse', 'HEAD']).stdout;
    const result = await tg.commitEx(repo, {
      message: '',
      allowEmpty: true,
      allowEmptyMessage: true,
    });
    expect(result.summary).toBe('');
    expect(native(['rev-parse', 'HEAD~1']).stdout).toBe(native0);
    expect(native(['log', '-1', '--format=%B']).stdout.trim()).toBe('');
  });
});
