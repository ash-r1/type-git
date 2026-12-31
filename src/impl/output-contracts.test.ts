import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast, lfsAtLeast } from '../../test/support/git-version.js';
import { createContext, createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { parseGitLog, parseLsTree, parsePorcelainV2 } from '../parsers/index.js';

// config --show-scope arrived in Git 2.26.
const LEGACY = !gitAtLeast(2, 26);
const HAS_LFS = spawnSync('git', ['lfs', 'version']).status === 0;
const SPECIAL_NAMES =
  process.platform === 'win32'
    ? ['日本語.txt', 'space name.txt']
    : [
        '日本語.txt',
        ' leading and trailing ',
        'tab\tname',
        'line\nname',
        'quote"name',
        'back\\slash',
      ];

describe('0.4 typed output contracts (real Git)', () => {
  let root: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-contracts-'));
    git = {
      runtime: createNodeAdapters(),
      home: root,
      env: {
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
    };
    repo = await initRepo(git, join(root, 'repo'), { initialBranch: 'main' });
    await tg.commit(repo, { message: 'initial', allowEmpty: true });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('round trips unusual names through status, ls-tree, diff, and bare repositories', async () => {
    for (const path of SPECIAL_NAMES) {
      await writeFile(join(repo.workdir, path), 'contents\n');
    }
    expect((await tg.status(repo, { untracked: 'all' })).entries.map((e) => e.path).sort()).toEqual(
      [...SPECIAL_NAMES].sort(),
    );
    await tg.add(repo, SPECIAL_NAMES);
    expect(await tg.diff(repo, undefined, { staged: true, nameOnly: true })).toEqual(
      expect.arrayContaining(SPECIAL_NAMES),
    );
    const nameStatus = await tg.diff(repo, undefined, { staged: true, nameStatus: true });
    expect(Object.keys(nameStatus)).toEqual(['files']);
    expect(nameStatus.files).toEqual(
      expect.arrayContaining(SPECIAL_NAMES.map((path) => ({ path, status: 'A' }))),
    );
    // Without nameOnly or nameStatus, the result is Git's output as printed, and nothing else.
    const patch = await tg.diff(repo, undefined, { staged: true });
    expect(Object.keys(patch)).toEqual(['raw']);
    expect(patch.raw).toContain('new file mode');
    const numstat = await tg.diff(repo, undefined, { staged: true, numstat: true });
    expect(Object.keys(numstat)).toEqual(['raw']);
    expect(numstat.raw).toMatch(/^1\t0\t/m);
    await tg.commit(repo, { message: 'files' });
    expect(await tg.lsTree(repo, 'HEAD', { nameOnly: true })).toEqual(
      expect.arrayContaining(SPECIAL_NAMES),
    );
    const entries = await tg.lsTree(repo, 'HEAD', { long: true });
    expect(entries).toHaveLength(SPECIAL_NAMES.length);
    expect(
      entries.every(
        (entry) => entry.type === 'blob' && entry.size === 9 && entry.hash.length === 40,
      ),
    ).toBe(true);
    const bare = await tg.clone(git, repo.workdir, join(root, 'bare'), { bare: true });
    expect(bare.kind).toBe('bare');
    expect(await tg.lsTree(bare, 'HEAD')).toEqual(await tg.lsTree(repo, 'HEAD'));
    expect(await tg.lsTree(bare, 'HEAD', { objectOnly: true })).toEqual(entries.map((e) => e.hash));
  });

  it('preserves both rename paths and the similarity score', async () => {
    const oldPath = SPECIAL_NAMES[0]!;
    const path = SPECIAL_NAMES[1]!;
    await writeFile(join(repo.workdir, oldPath), 'unchanged\n');
    await tg.add(repo, oldPath);
    await tg.commit(repo, { message: 'before rename' });
    await tg.mv(repo, oldPath, path);
    expect((await tg.status(repo)).entries).toEqual([
      { path, originalPath: oldPath, index: 'R', workdir: '.' },
    ]);
    expect(
      (await tg.diff(repo, undefined, { staged: true, nameStatus: true, detectRenames: true }))
        .files,
    ).toEqual([{ path, oldPath, status: 'R', similarity: 100 }]);
  });

  it('preserves control characters and whitespace in commit bodies with user log settings enabled', async () => {
    await tg.configSetRaw(repo, 'log.showSignature', 'true');
    await tg.configSetRaw(repo, 'log.showNotes', 'true');
    await tg.configSetRaw(repo, 'log.decorate', 'full');
    await tg.configSetRaw(repo, 'color.ui', 'always');
    const message = 'subject\n\n  body\x01with record-like text\nlast line  \n';
    await tg.commit(repo, { message, allowEmpty: true, cleanup: 'verbatim' });
    const commits = await tg.log(repo, { maxCount: 2 });
    expect(commits).toHaveLength(2);
    expect(commits[0]?.subject).toBe('subject');
    expect(commits[0]?.body).toBe('  body\x01with record-like text\nlast line  \n');
    expect(commits[1]?.subject).toBe('initial');
  });

  it('returns actual config values including whitespace, newlines, tabs, and empty strings in all contexts', async () => {
    const bare = await initRepo(git, join(root, 'bare'), { bare: true });
    // The same checks run against repository config and global config.
    const repoView = (target: tg.Repo) => ({
      get: (key: 'core.filemode' | 'push.default') => tg.configGet(target, key),
      getAll: (key: 'push.default') => tg.configGetAll(target, key),
      getRaw: (key: string, opts?: Parameters<typeof tg.configGetRaw>[2]) =>
        tg.configGetRaw(target, key, opts as never) as Promise<string | string[] | undefined>,
      setRaw: (key: string, value: string, opts?: Parameters<typeof tg.configSetRaw>[3]) =>
        tg.configSetRaw(target, key, value, opts),
      list: (opts?: Parameters<typeof tg.configList>[1]) => tg.configList(target, opts),
    });
    const globalView: ReturnType<typeof repoView> = {
      get: (key) => tg.globalConfigGet(git, key),
      getAll: (key) => tg.globalConfigGetAll(git, key),
      getRaw: (key, opts) =>
        tg.globalConfigGetRaw(git, key, opts as never) as Promise<string | string[] | undefined>,
      setRaw: (key, value, opts) => tg.globalConfigSetRaw(git, key, value, opts),
      list: (opts) => tg.globalConfigList(git, opts),
    };
    for (const config of [repoView(repo), repoView(bare), globalView]) {
      await config.setRaw('test.multi', '  first\nsecond\t= third  ');
      await config.setRaw('test.multi', '', { add: true });
      expect(await config.getRaw('test.multi', { all: true })).toEqual([
        '  first\nsecond\t= third  ',
        '',
      ]);
      expect(await config.getRaw('test.multi')).toBe('');
      expect(await config.getRaw('test.missing')).toBeUndefined();
      expect(await config.getRaw('test.missing', { all: true })).toEqual([]);
      expect(await config.getRaw('test.missing', { default: ' fallback ' })).toBe(' fallback ');
      const listed = (await config.list({ showOrigin: true, showScope: !LEGACY })).filter(
        (e) => e.key === 'test.multi',
      );
      expect(listed.map((e) => e.value)).toEqual(['  first\nsecond\t= third  ', '']);
      expect(listed.every((e) => e.origin?.startsWith('file:') && (LEGACY || e.scope))).toBe(true);
      await config.setRaw('core.filemode', 'yes');
      expect(await config.get('core.filemode')).toBe('true');
      await config.setRaw('core.filemode', '');
      expect(await config.get('core.filemode')).toBe('false');
      await config.setRaw('core.filemode', '2');
      expect(await config.get('core.filemode')).toBe('true');
      expect(await config.getRaw('core.filemode', { type: 'bool' })).toBe('true');
      await config.setRaw('push.default', 'nonsense');
      await expect(config.get('push.default')).rejects.toMatchObject({ kind: 'ParseError' });
      await config.setRaw('push.default', 'simple', { add: true });
      expect(await config.get('push.default')).toBe('simple');
      await expect(config.getAll('push.default')).rejects.toMatchObject({ kind: 'ParseError' });
    }
  });

  it('distinguishes implicit true from an explicitly empty false config value', async () => {
    await tg.raw(repo, ['config', '--unset-all', 'core.filemode']);
    await writeFile(join(repo.workdir, '.git', 'config'), '\n[core]\n filemode\n', { flag: 'a' });
    expect(await tg.configGet(repo, 'core.filemode')).toBe('true');
    await tg.configSetRaw(repo, 'core.filemode', '');
    expect(await tg.configGet(repo, 'core.filemode')).toBe('false');
  });

  it('does not hide malformed config as a missing key', async () => {
    await writeFile(join(repo.workdir, '.git', 'config'), '[invalid');
    await expect(tg.configGet(repo, 'user.name')).rejects.toMatchObject({ kind: 'NonZeroExit' });
    await expect(tg.configGetAll(repo, 'user.name')).rejects.toMatchObject({ kind: 'NonZeroExit' });
    await expect(tg.configGetRaw(repo, 'user.name')).rejects.toMatchObject({ kind: 'NonZeroExit' });
  });

  it('propagates cancellation across optional results and merge', async () => {
    const signal = AbortSignal.abort();
    for (const operation of [
      () => tg.configGet(repo, 'user.name', { signal }),
      () => tg.configGetRaw(repo, 'user.name', { signal }),
      () => tg.branchCurrent(repo, { signal }),
      () => tg.merge(repo, 'main', { signal }),
    ]) {
      await expect(operation()).rejects.toMatchObject({ kind: 'Aborted' });
    }
  });

  it('throws on failed merge operands instead of inventing a conflict result', async () => {
    await expect(tg.merge(repo, 'missing-branch')).rejects.toMatchObject({ kind: 'NonZeroExit' });
  });

  it('returns all real unmerged paths, including modify/delete conflicts', async () => {
    await writeFile(join(repo.workdir, 'conflict'), 'base\n');
    await tg.add(repo, 'conflict');
    await tg.commit(repo, { message: 'base' });
    await tg.branchCreate(repo, 'other');
    await tg.rm(repo, 'conflict');
    await tg.commit(repo, { message: 'delete' });
    await tg.checkout(repo, 'other');
    await writeFile(join(repo.workdir, 'conflict'), 'changed\n');
    await tg.add(repo, 'conflict');
    await tg.commit(repo, { message: 'modify' });
    expect(await tg.mergeEx(repo, 'main')).toMatchObject({
      success: false,
      conflicts: ['conflict'],
    });
  });

  it('keeps pre-existing files when init or clone is cancelled', async () => {
    const destination = join(root, 'existing');
    await mkdir(destination);
    await writeFile(join(destination, 'keep'), 'user data');
    for (const operation of [
      () => initRepo(git, destination, { signal: AbortSignal.abort() }),
      () => tg.clone(git, repo.workdir, destination, { signal: AbortSignal.abort() }),
    ]) {
      await expect(operation()).rejects.toMatchObject({ kind: 'Aborted' });
      expect(await readFile(join(destination, 'keep'), 'utf8')).toBe('user data');
    }
  });

  it('uses the complete transport option set for bare repositories', async () => {
    const destination = await initRepo(git, join(root, 'remote'), { bare: true });
    const bare = await tg.clone(git, repo.workdir, join(root, 'source'), { bare: true });
    await tg.remoteAdd(bare, 'destination', destination.gitDir);
    await tg.push(bare, { remote: 'destination', refspec: 'main', dryRun: true });
    expect((await tg.raw(destination, ['show-ref'])).exitCode).toBe(1);
    await tg.push(bare, {
      remote: 'destination',
      refspec: 'main',
      forceWithLease: { refname: 'refs/heads/main', expect: '' },
    });
    expect((await tg.raw(destination, ['show-ref'])).exitCode).toBe(0);
  });

  it('rejects invalid runtime options before spawning Git', async () => {
    const adapters = createNodeAdapters();
    const spy = vi.spyOn(adapters.exec, 'spawn');
    const client = { runtime: adapters };
    const checkedRepo = await tg.openRepo(client, repo.workdir);
    spy.mockClear();
    const invalidCalls = [
      () => tg.log(checkedRepo, { stat: true } as never),
      () => tg.status(checkedRepo, { porcelain: 1 } as never),
      () => tg.lsTree(checkedRepo, 'HEAD', { nameOnly: true, objectOnly: true } as never),
      () => tg.fetch(checkedRepo, { all: true, remote: 'origin' } as never),
      () => tg.push(checkedRepo, { all: true, refspec: 'main' } as never),
      () => tg.commit(checkedRepo, { dryRun: true } as never),
      () => tg.revParse(checkedRepo, { gitDir: true, isBareRepository: true } as never),
      () => tg.log(checkedRepo, { maxCount: Number.NaN }),
      () => tg.diff(checkedRepo, undefined, { context: -1 }),
    ];
    for (const call of invalidCalls) {
      await expect(call()).rejects.toBeInstanceOf(GitArgumentError);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it.runIf(HAS_LFS)('returns LFS status and file metadata from validated JSON', async () => {
    await tg.lfsInstall(repo);
    await tg.lfsTrack(repo, '*.bin');
    expect((await tg.lfsStatus(repo)).files).toEqual([]);
    expect(await tg.lfsLsFiles(repo)).toEqual([]);
    await writeFile(join(repo.workdir, 'asset.bin'), 'contents');
    await tg.add(repo, '.');
    expect((await tg.lfsStatus(repo)).files).toContainEqual({ name: 'asset.bin', status: 'A' });
  });

  // Several native Git/LFS processes must finish before fixture cleanup begins.
  it.runIf(HAS_LFS)(
    'returns committed LFS file metadata from validated JSON',
    async () => {
      await tg.lfsInstall(repo);
      await tg.lfsTrack(repo, '*.bin');
      await writeFile(join(repo.workdir, 'asset.bin'), 'contents');
      await tg.add(repo, '.');
      await tg.remoteAdd(repo, 'origin', repo.workdir);
      await tg.commit(repo, { message: 'LFS file' });
      // `git lfs fetch --dry-run` arrived in Git LFS 3.7.0.
      if (lfsAtLeast(3, 7)) {
        await tg.lfsFetch(repo, { remote: 'origin', dryRun: true, onLfsProgress: vi.fn() });
      }
      const files = await tg.lfsLsFiles(repo);
      expect(files).toHaveLength(1);
      expect(files[0]).toMatchObject({ path: 'asset.bin', size: 8, status: 'checked-out' });
      expect(files[0]?.oid).toHaveLength(64);
    },
    30000,
  );
});

describe('malformed machine output', () => {
  it('throws ParseError instead of silently discarding records', () => {
    for (const parse of [
      () => parseGitLog('invalid'),
      () => parseLsTree('invalid'),
      () => parsePorcelainV2('1 invalid'),
    ]) {
      expect(parse).toThrow(expect.objectContaining({ kind: 'ParseError' }));
    }
  });
});

import { checkRepositoryContract } from '../../test/contracts/repository.js';

// The shared contract exercises a sequence of real Git commands on hosted workers.
it('shared repository contracts through the type-git/node createContext entrypoint', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'type-git-node-contracts-'));
  try {
    const git = await createContext({
      home: directory,
      companionBinaries: { gitk: 'git' },
    });
    await checkRepositoryContract(git, directory, (path, value) => writeFile(path, value));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30000);

it('commit stats are independent of human-readable quiet output', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'type-git-commit-stats-'));
  try {
    const git = { runtime: createNodeAdapters(), home: directory };
    const repo = await initRepo(git, join(directory, 'repo'));
    await tg.configSet(repo, 'user.name', 'Test');
    await tg.configSet(repo, 'user.email', 'test@example.com');
    await writeFile(join(repo.workdir, 'file'), 'one\ntwo\n');
    await tg.add(repo, 'file');
    expect(await tg.commitEx(repo, { message: 'initial', quiet: true })).toMatchObject({
      filesChanged: 1,
      insertions: 2,
      deletions: 0,
    });
    await writeFile(join(repo.workdir, 'file'), 'one\n');
    await tg.stashPush(repo, { message: 'subject: with punctuation' });
    const stashes = await tg.stashList(repo);
    expect(stashes).toHaveLength(1);
    expect(stashes[0]?.commit).toHaveLength(40);
    expect(stashes[0]?.message).toBe('subject: with punctuation');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

import { checkWorkflowContract } from '../../test/contracts/workflow.js';
import { initRepo } from '../../test/support/init-repo.js';

it('shared workflow contracts through the type-git/node createContext entrypoint', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'type-git-node-workflow-'));
  try {
    const git = await createContext({
      home: directory,
    });
    await checkWorkflowContract(git, directory, {
      write: (path, value) => writeFile(path, value),
      read: (path) => readFile(path, 'utf8'),
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 60000);
