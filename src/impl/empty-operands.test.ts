/**
 * Empty revision operands and option values in the convenience APIs.
 *
 * These values used to be dropped by truthiness checks, so `repo.reset('')` ran `git reset` and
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
import { TypeGit } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';

const USE_LEGACY_VERSION = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';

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
    const git = new TypeGit({
      home: root,
      inheritEnv: false,
      env,
      useLegacyVersion: USE_LEGACY_VERSION,
    });
    repo = await git.init(join(root, 'repo'));
    await writeFile(join(repo.workdir, 'tracked'), 'one\n');
    await repo.add('tracked');
    await repo.commit({ message: 'one' });
    await writeFile(join(repo.workdir, 'tracked'), 'two\n');
    await repo.commit({ message: 'two', all: true });
    // A staged change and a separate worktree change, so reset/restore/checkout would show.
    await writeFile(join(repo.workdir, 'tracked'), 'staged\n');
    await repo.add('tracked');
    await writeFile(join(repo.workdir, 'tracked'), 'worktree\n');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const empty: string = '';

  const cases: readonly [string, (r: WorktreeRepo) => Promise<unknown>, readonly string[]][] = [
    // `empty` is typed as string: the literal '' is already a type error for these operands.
    ['reset target', (r) => r.reset(empty), ['reset', '', '--']],
    [
      'reset target with a mode',
      (r) => r.reset(empty, { mode: 'hard' }),
      ['reset', '--hard', '', '--'],
    ],
    ['diff target', (r) => r.diff(empty), ['diff', '']],
    ['log ref', (r) => r.log({ ref: '' }), ['log', '']],
    ['rebase upstream', (r) => r.rebase({ upstream: '' }), ['rebase', '']],
    [
      'rebase onto',
      (r) => r.rebase({ onto: '', upstream: 'HEAD' }),
      ['rebase', '--onto', '', 'HEAD'],
    ],
    [
      'restore source',
      (r) => r.restore('tracked', { source: '' }),
      ['restore', '--source', '', '--', 'tracked'],
    ],
    [
      'path checkout source',
      (r) => r.checkout(['tracked'], { source: '' }),
      ['checkout', '', '--', 'tracked'],
    ],
    [
      'switch start point',
      (r) => r.switch('created', { create: true, startPoint: '' }),
      ['switch', '-c', 'created', ''],
    ],
    [
      'branch start point',
      (r) => r.branch.create('created', { startPoint: '' }),
      ['branch', 'created', ''],
    ],
    [
      'checkout start point',
      (r) => r.checkout('created', { createBranch: true, startPoint: '' }),
      ['checkout', '-b', 'created', ''],
    ],
    [
      'commit fixup',
      (r) => r.commit({ fixup: '', allowEmpty: true }),
      ['commit', '--allow-empty', '--fixup', ''],
    ],
    [
      'commit squash',
      (r) => r.commit({ squash: '', allowEmpty: true }),
      ['commit', '--allow-empty', '--squash', ''],
    ],
    [
      'commit reuseMessage',
      (r) => r.commit({ reuseMessage: '', allowEmpty: true }),
      ['commit', '--allow-empty', '--reuse-message', ''],
    ],
    [
      'commit file',
      (r) => r.commit({ file: '', allowEmpty: true }),
      ['commit', '--allow-empty', '--file', ''],
    ],
    [
      'commit date',
      (r) => r.commit({ message: 'm', allowEmpty: true, date: '' }),
      ['commit', '-m', 'm', '--allow-empty', '--date', ''],
    ],
    ['tag commit', (r) => r.tag.create('t-empty', { commit: '' }), ['tag', 't-empty', '']],
    [
      'worktree commitish',
      (r) => r.worktree.add('../wt-empty', { commitish: '' }),
      ['worktree', 'add', '../wt-empty', ''],
    ],
    [
      'worktree prune expire',
      (r) => r.worktree.prune({ expire: '' }),
      ['worktree', 'prune', '--expire='],
    ],
    ['pull remote', (r) => r.pull({ remote: '' }), ['pull', '']],
    ['lfs ls-files ref', (r) => r.lfs.lsFiles({ ref: '' }), ['lfs', 'ls-files', '']],
    [
      'submodule branch',
      (r) => r.submodule.add('../sub', 'sub', { branch: '' }),
      ['submodule', 'add', '-b', '', '../sub', 'sub'],
    ],
    [
      'submodule name',
      (r) => r.submodule.add('../sub', 'sub', { name: '' }),
      ['submodule', 'add', '--name', '', '../sub', 'sub'],
    ],
    [
      'submodule reference',
      (r) => r.submodule.add('../sub', 'sub', { reference: '' }),
      ['submodule', 'add', '--reference', '', '../sub', 'sub'],
    ],
    ['merge strategy', (r) => r.merge('HEAD', { strategy: '' }), ['merge', '-s', '', 'HEAD']],
    ['pull strategy', (r) => r.pull({ strategy: '' }), ['pull', '--strategy=']],
    [
      'rebase strategy',
      (r) => r.rebase({ strategy: '', upstream: 'HEAD' }),
      ['rebase', '--strategy', '', 'HEAD'],
    ],
    [
      'cherry-pick strategy',
      (r) => r.cherryPick('HEAD', { strategy: '' }),
      ['cherry-pick', '--strategy', '', 'HEAD'],
    ],
    [
      'revert strategy',
      (r) => r.revert('HEAD', { strategy: '' }),
      ['revert', '--strategy', '', 'HEAD'],
    ],
    [
      'submodule update filter',
      (r) => r.submodule.update({ init: true, filter: '' }),
      ['submodule', 'update', '--init', '--filter='],
    ],
    ['ls-remote sort', (r) => r.lsRemote('.', { sort: '' }), ['ls-remote', '--sort', '', '.']],
    ['tag sort', (r) => r.tag.list({ sort: '' }), ['tag', '-l', '--sort=']],
    ...(['contains', 'noContains', 'merged', 'noMerged', 'pointsAt'] as const).flatMap(
      (key): [string, (r: WorktreeRepo) => Promise<unknown>, readonly string[]][] => {
        const flag = `--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}=`;
        return [
          [`branch ${key}`, (r) => r.branch.list({ [key]: '' }), ['branch', flag]],
          [`tag ${key}`, (r) => r.tag.list({ [key]: '' }), ['tag', '-l', flag]],
        ];
      },
    ),
    // Git cannot open an empty pathspec file.
    [
      'add pathspecFromFile',
      (r) => r.add([], { pathspecFromFile: '' }),
      ['add', '--pathspec-from-file='],
    ],
    [
      'reset pathspecFromFile',
      (r) => r.reset(undefined, { pathspecFromFile: '' }),
      ['reset', '--pathspec-from-file='],
    ],
    [
      'restore pathspecFromFile',
      (r) => r.restore([], { pathspecFromFile: '', worktree: true }),
      ['restore', '--worktree', '--pathspec-from-file='],
    ],
    [
      'rm pathspecFromFile',
      (r) => r.rm([], { pathspecFromFile: '' }),
      ['rm', '--pathspec-from-file='],
    ],
    [
      'stash pathspecFromFile',
      (r) => r.stash.push({ pathspecFromFile: '' }),
      ['stash', 'push', '--pathspec-from-file='],
    ],
    [
      'commit pathspecFromFile',
      (r) => r.commit({ message: 'm', pathspecFromFile: '' }),
      ['commit', '-m', 'm', '--pathspec-from-file='],
    ],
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

  it('still emits nonempty revisions and option values', async () => {
    const before = snapshot();
    await repo.restore('tracked', { source: 'HEAD', worktree: true });
    expect(native(['diff', '--no-color']).stdout).toContain('+two');
    await writeFile(join(repo.workdir, 'tracked'), 'worktree\n');
    expect(snapshot()).toEqual(before);
    const commits = await repo.log({ ref: 'HEAD~1' });
    expect(commits.map((c) => c.subject)).toEqual(['one']);
    const diff = await repo.diff('HEAD~1', { paths: ['tracked'] });
    expect('raw' in diff && diff.raw).toContain('+worktree');
  });

  it('forwards empty values that Git accepts with a meaning of their own', async () => {
    native(['tag', 'v-empty']);
    try {
      // `git tag -l ''` lists no tags, unlike `git tag -l`.
      expect(native(['tag', '-l', '']).stdout).toBe('');
      expect(await repo.tag.list({ pattern: '' })).toEqual([]);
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
      expect((await repo.log({ ref: old })).map((c) => c.hash)).toEqual([old]);
      expect(await repo.log({ ref: old, since: '' })).toEqual([]);
      // `git show --format=` prints no commit header.
      const shown = await repo.show('HEAD', { format: '' });
      expect(shown).toBe(native(['show', '--format=', 'HEAD']).stdout);
      expect(shown).not.toContain('Author:');
      // `git pull self ''` merges the remote's HEAD, while `git pull self` needs a configured
      // branch for a remote that is not the upstream.
      native(['remote', 'add', 'self', '.']);
      expect(native(['pull', 'self']).status).not.toBe(0);
      await expect(repo.pull({ remote: 'self', branch: '' })).resolves.toBeUndefined();
      // `git remote add -t ''` writes the refspec for an empty branch name, which later Git
      // commands then refuse as invalid.
      await repo.remote.add('empty-track', '.', { track: '' });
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

  it('forwards an empty merge message, which Git refuses for a merge commit', async () => {
    const head = native(['rev-parse', 'HEAD']).stdout;
    native(['stash', 'push', '-q']);
    // Two empty commits on HEAD, one on each side, so the merge needs a merge commit.
    const side = native(['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'side']).stdout.trim();
    native(['branch', 'empty-merge', side]);
    native(['commit', '-q', '--allow-empty', '-m', 'main side']);
    try {
      await expect(repo.merge('empty-merge', { message: '', ff: false })).rejects.toThrow(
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
    const git = new TypeGit({ home: root, inheritEnv: false, env });
    // `git init --template=` copies no templates, so no description file appears.
    const plain = await git.init(join(root, 'init-template'), { template: '' });
    expect(spawnSync('git', ['-C', plain.workdir, 'rev-parse', '--git-dir']).status).toBe(0);
    expect(existsSync(join(plain.workdir, '.git', 'description'))).toBe(false);
    expect(
      spawnSync('git', ['init', '--initial-branch', '', join(root, 'init-native')]).status,
    ).not.toBe(0);
    await expect(git.init(join(root, 'init-branch'), { initialBranch: '' })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    expect(existsSync(join(root, 'init-branch'))).toBe(false);
  });

  it('forwards an empty commit message instead of opening an editor', async () => {
    // Without allowEmptyMessage, Git aborts on the empty message itself.
    await expect(repo.commit({ message: '', allowEmpty: true })).rejects.toThrow(
      /empty commit message/,
    );
    const native0 = native(['rev-parse', 'HEAD']).stdout;
    const result = await repo.commit({ message: '', allowEmpty: true, allowEmptyMessage: true });
    expect(result.summary).toBe('');
    expect(native(['rev-parse', 'HEAD~1']).stdout).toBe(native0);
    expect(native(['log', '-1', '--format=%B']).stdout.trim()).toBe('');
  });
});
