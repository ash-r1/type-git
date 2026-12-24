/**
 * Functions that return one ref name, path or URL from Git's output keep whitespace that belongs
 * to the value: only the line end is removed. A ref name may end in Unicode whitespace such as
 * U+3000, and a path or URL may end in spaces.
 */

import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { ExecAdapter } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';

const env = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};

/** File names ending in a space are not allowed on Windows. */
const trailingSpacePaths = process.platform !== 'win32';

describe('values that end in whitespace', () => {
  let base: string;
  let git: GitContext;
  let repo: WorktreeRepo;

  beforeAll(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-untrimmed-')));
    git = { runtime: createNodeAdapters(), env };
    repo = await tg.init(git, join(base, 'work'), { initialBranch: 'main' });
    await tg.raw(repo, ['commit', '--allow-empty', '-m', 'first']);
  }, 60_000);

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('reads a branch name that ends in U+3000', async () => {
    await tg.raw(repo, ['update-ref', 'refs/heads/topic\u3000', 'HEAD']);
    await tg.raw(repo, ['symbolic-ref', 'HEAD', 'refs/heads/topic\u3000']);
    try {
      expect(await tg.branchCurrent(repo)).toBe('topic\u3000');
      expect(await tg.symbolicRef(repo, 'HEAD')).toBe('refs/heads/topic\u3000');
      expect(await tg.revParse(repo, 'HEAD', { abbrevRef: true })).toBe('topic\u3000');
      expect(await tg.revParse(repo, 'HEAD', { symbolicFullName: true })).toBe(
        'refs/heads/topic\u3000',
      );
    } finally {
      await tg.raw(repo, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
    }
  });

  it('reads a remote URL that ends in a space', async () => {
    await tg.raw(repo, ['remote', 'add', 'spaced', '../origin ']);
    expect(await tg.remoteGetUrl(repo, 'spaced')).toBe('../origin ');
  });

  it('lists tag names and remote URLs as Git prints them', async () => {
    await tg.raw(repo, ['tag', '\u3000lead']);
    await tg.raw(repo, ['tag', 'trail\u3000']);
    expect(await tg.tagList(repo)).toEqual(['trail\u3000', '\u3000lead'].sort());
    for (const lines of [0, -1]) {
      expect(await tg.tagList(repo, { lines })).toEqual(['trail\u3000', '\u3000lead'].sort());
    }
    // With lines, Git's column padding and message indentation are not part of the result.
    await tg.raw(repo, ['tag', '-a', 'msg', '-m', 'subject\n\nbody']);
    expect(await tg.tagList(repo, { lines: 3, pattern: 'msg' })).toEqual([
      'msg             subject',
      'body',
    ]);
    await tg.raw(repo, ['tag', '-d', 'msg']);
    const remotes = await tg.remoteList(repo);
    expect(remotes.find((remote) => remote.name === 'spaced')).toMatchObject({
      fetchUrl: '../origin ',
      pushUrl: '../origin ',
    });
  });

  it('lists pruned remote branches that end in U+3000', async () => {
    const origin = await tg.init(git, join(base, 'origin'), { initialBranch: 'main' });
    await tg.raw(origin, ['commit', '--allow-empty', '-m', 'o']);
    await tg.raw(origin, ['branch', 'gone\u3000']);
    await tg.raw(origin, ['branch', 'line\u2028']);
    const clone = await tg.clone(git, join(base, 'origin'), join(base, 'clone'));
    await tg.raw(origin, ['branch', '-D', 'gone\u3000']);
    await tg.raw(origin, ['branch', '-D', 'line\u2028']);
    expect((await tg.remotePrune(clone as WorktreeRepo, 'origin')).sort()).toEqual(
      ['origin/gone\u3000', 'origin/line\u2028'].sort(),
    );
  });

  it.runIf(trailingSpacePaths)('reads a top-level path that ends in a space', async () => {
    const dir = join(base, 'spaced ');
    await mkdir(dir);
    const spaced = await tg.init(git, dir, { initialBranch: 'main' });
    expect(await tg.revParse(spaced, { showToplevel: true })).toBe(dir);
  });

  it.runIf(trailingSpacePaths)('lists cleaned paths that end in a space', async () => {
    const dir = join(base, 'clean');
    const work = await tg.init(git, dir, { initialBranch: 'main' });
    await writeFile(join(dir, 'file '), 'x\n');
    expect(await tg.clean(work, { force: true, dryRun: true })).toEqual(['file ']);
  });

  it('reads submodule URLs and branches as Git prints them', async () => {
    const sub = await tg.init(git, join(base, 'sub'), { initialBranch: 'main' });
    await tg.raw(sub, ['commit', '--allow-empty', '-m', 'sub']);
    const parent = await tg.init(git, join(base, 'parent'), { initialBranch: 'main' });
    const added = await tg.raw(parent, [
      '-c',
      'protocol.file.allow=always',
      'submodule',
      'add',
      '-q',
      join(base, 'sub'),
      'sub',
    ]);
    expect(added.exitCode, added.stderr).toBe(0);
    await tg.raw(parent, ['config', '-f', '.gitmodules', 'submodule.sub.url', '../sub ']);
    await tg.raw(parent, ['config', '-f', '.gitmodules', 'submodule.sub.branch', 'topic\u3000']);
    const [entry] = await tg.submoduleList(parent);
    expect(entry?.url).toBe('../sub ');
    expect(entry?.branch).toBe('topic\u3000');
  });

  it('reads git lfs env paths untrimmed and the indented SSH endpoint', async () => {
    const runtime = createNodeAdapters();
    let output = [
      'git-lfs/3.8.0 (GitHub; linux amd64; go 1.24)',
      'git version 2.56.1',
      '',
      'Endpoint=https://example.test/repo.git/info/lfs (auth=none)',
      '  SSH=git@example.test:repo.git',
      'LocalWorkingDir=/work/repo ',
      'LocalGitDir=/work/repo /.git',
      'TempDir=/work/repo /.git/lfs/tmp',
      'ConcurrentTransfers=8',
      '',
    ].join('\n');
    const exec: ExecAdapter = {
      getCapabilities: () => runtime.exec.getCapabilities(),
      spawn: (options, handlers) => {
        const at = options.argv.indexOf('lfs');
        if (at >= 0 && options.argv[at + 1] === 'env') {
          return Promise.resolve({ stdout: output, stderr: '', exitCode: 0, aborted: false });
        }
        return runtime.exec.spawn(options, handlers);
      },
    };
    const watched = await tg.openRepo({ runtime: { ...runtime, exec }, env }, repo.workdir);
    const info = await tg.lfsEnv(watched);
    expect(info.lfsVersion).toBe('3.8.0');
    expect(info.gitVersion).toBe('2.56.1');
    expect(info.sshEndpoint).toBe('git@example.test:repo.git');
    expect(info.localWorkingDir).toBe('/work/repo ');
    expect(info.localGitDir).toBe('/work/repo /.git');
    expect(info.tempDir).toBe('/work/repo /.git/lfs/tmp');
    expect(info.concurrentTransfers).toBe(8);
    // An SSH line under another remote's endpoint is not the default endpoint's.
    output = [
      'Endpoint=https://example.test/a.git/info/lfs (auth=none)',
      'Endpoint (backup)=https://backup.test/repo.git/info/lfs (auth=none)',
      '  SSH=git@backup.test:repo.git',
      '',
    ].join('\n');
    expect((await tg.lfsEnv(watched)).sshEndpoint).toBeUndefined();
    // Fields Git LFS did not print (no remote: no endpoint) are left out, not ''.
    output = ['LocalWorkingDir=/work/repo', ''].join('\n');
    expect(await tg.lfsEnv(watched)).toEqual({ localWorkingDir: '/work/repo' });
  });
});
