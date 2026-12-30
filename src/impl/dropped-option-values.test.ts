/**
 * A value outside an option's type, as an untyped caller can pass it, is refused before Git runs.
 * The builders pick an argv word per known value, so such a value used to be dropped without a
 * word, leaving Git's default (or the configured behavior) in place.
 */

import { describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import type { RuntimeAdapters } from '../core/adapters.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

function recording(calls: string[][]): RuntimeAdapters {
  return {
    exec: {
      getCapabilities: () => ({
        canSpawnProcess: true,
        canReadEnv: true,
        canWriteTemp: true,
        supportsAbortSignal: true,
        supportsKillSignal: true,
        runtime: 'node' as const,
      }),
      spawn: async (options) => {
        calls.push([...options.argv]);
        return { stdout: '', stderr: '', exitCode: 0, aborted: false };
      },
    },
    fs: {
      createTempFile: async () => '/tmp/type-git-dropped/temp',
      tail: async () => undefined,
      deleteFile: async () => undefined,
      deleteDirectory: async () => undefined,
      exists: async () => true,
      writeFile: async () => undefined,
    },
  } as RuntimeAdapters;
}

async function argvOf(call: (repo: WorktreeRepo) => Promise<unknown>): Promise<string[][]> {
  const calls: string[][] = [];
  const repo = createWorktreeRepo(new CliRunner(recording(calls)), '/repo');
  // Parsers may reject the empty recorded output; only the argv matters here.
  await call(repo).catch((error: unknown) => {
    if (error instanceof GitArgumentError) {
      throw error;
    }
  });
  return calls;
}

const bogus = 'bogus' as never;

describe('option values outside the type', () => {
  const refused: [string, (repo: WorktreeRepo) => Promise<unknown>, string][] = [
    ['pull rebase', (r) => tg.pull(r, { rebase: bogus }), 'pull: rebase must be'],
    [
      'pull recurseSubmodules',
      (r) => tg.pull(r, { recurseSubmodules: bogus }),
      'pull: recurseSubmodules must be',
    ],
    ['pull log', (r) => tg.pull(r, { log: bogus }), 'pull: log must be'],
    ['pull gpgSign', (r) => tg.pull(r, { gpgSign: 1 as never }), 'pull: gpgSign must be'],
    ['merge log', (r) => tg.merge(r, 'topic', { log: bogus }), 'merge: log must be'],
    ['merge gpgSign', (r) => tg.merge(r, 'topic', { gpgSign: null as never }), 'merge: gpgSign'],
    [
      'cherryPick gpgSign',
      (r) => tg.cherryPick(r, 'topic', { gpgSign: 1 as never }),
      'cherryPick: gpgSign must be',
    ],
    ['revert gpgSign', (r) => tg.revert(r, 'HEAD', { gpgSign: 1 as never }), 'revert: gpgSign'],
    ['rebase gpgSign', (r) => tg.rebase(r, { gpgSign: 1 as never }), 'rebase: gpgSign must be'],
    // An empty key ID would become a bare -S, which signs with the default key.
    ['merge empty gpgSign', (r) => tg.merge(r, 'topic', { gpgSign: '' }), 'merge: gpgSign must'],
    [
      'commit empty gpgSign',
      (r) => tg.commit(r, { message: 'm', gpgSign: '' }),
      'commit: gpgSign must be',
    ],
    [
      'commit gpgSign null',
      (r) => tg.commit(r, { message: 'm', gpgSign: null as never }),
      'commit: gpgSign must be',
    ],
    [
      'commit gpgSign 0',
      (r) => tg.commit(r, { message: 'm', gpgSign: 0 as never }),
      'commit: gpgSign must be',
    ],
    ['pull empty gpgSign', (r) => tg.pull(r, { gpgSign: '' }), 'pull: gpgSign must be'],
    ['rebase empty gpgSign', (r) => tg.rebase(r, { gpgSign: '' }), 'rebase: gpgSign must be'],
    ['revert empty gpgSign', (r) => tg.revert(r, 'HEAD', { gpgSign: '' }), 'revert: gpgSign'],
    [
      'cherryPick empty gpgSign',
      (r) => tg.cherryPick(r, 'topic', { gpgSign: '' }),
      'cherryPick: gpgSign must be',
    ],
    [
      'fetch recurseSubmodules',
      (r) => tg.fetch(r, { recurseSubmodules: bogus }),
      'fetch: recurseSubmodules must be',
    ],
    [
      'push recurseSubmodules',
      (r) => tg.push(r, { recurseSubmodules: '' as never }),
      'push: recurseSubmodules must be',
    ],
    ['push signed', (r) => tg.push(r, { signed: 'yes' as never }), 'push: signed must be'],
    [
      'diff detectRenames',
      (r) => tg.diff(r, undefined, { detectRenames: 50 as never }),
      'diff: detect',
    ],
    [
      'diff detectCopies',
      (r) => tg.diff(r, undefined, { detectCopies: 1 as never }),
      'diff: detect',
    ],
    [
      'diff detectRewrites',
      (r) => tg.diff(r, undefined, { detectRewrites: 1 as never }),
      'diff: detect',
    ],
    [
      'status findRenames',
      (r) => tg.status(r, { findRenames: '50' as never }),
      'status: [status.findRenames]',
    ],
    [
      'fetch prune',
      (r) => tg.fetch(r, { prune: 'false' as never }),
      'fetch: prune must be a boolean or \'no\' (got "false").',
    ],
    [
      'pull autostash',
      (r) => tg.pull(r, { autostash: 'yes' as never }),
      "pull: autostash must be a boolean or 'no'",
    ],
    [
      'branchCreate track',
      (r) => tg.branchCreate(r, 'b', { track: 'false' as never }),
      "branchCreate: track must be a boolean or 'no'",
    ],
    [
      'commit verbose',
      (r) => tg.commit(r, { message: 'm', verbose: 1 as never }),
      "commit: verbose must be a boolean or 'no' (got 1).",
    ],
    [
      'push followTags',
      (r) => tg.push(r, { followTags: 'No' as never }),
      "push: followTags must be a boolean or 'no'",
    ],
    ['lfsPull remote', (r) => tg.lfsPull(r, { remote: '' }), 'lfsPull: remote must not be empty'],
    [
      'lfsPull include',
      (r) => tg.lfsPull(r, { include: '*.bin' as never }),
      'lfsPull: include must be an array',
    ],
    [
      'lfsPull exclude',
      (r) => tg.lfsPull(r, { exclude: '*.bin' as never }),
      'lfsPull: exclude must be an array',
    ],
    [
      'lfsFetch remote',
      (r) => tg.lfsFetch(r, { remote: '' }),
      'lfsFetch: remote must not be empty; leave it out to use the default remote.',
    ],
    ['lfsLock remote', (r) => tg.lfsLock(r, 'a.bin', { remote: '' }), 'lfsLock: remote must'],
    ['lfsUnlock remote', (r) => tg.lfsUnlock(r, 'a.bin', { remote: '' }), 'lfsUnlock: remote'],
    ['lfsLocks remote', (r) => tg.lfsLocks(r, { remote: '' }), 'lfsLocks: remote must not be'],
    // Empty values that Git refuses, or that no member of the type allows.
    ['status ignoreSubmodules', (r) => tg.status(r, { ignoreSubmodules: '' as never }), 'status:'],
    ['diff wordDiff', (r) => tg.diff(r, undefined, { wordDiff: '' as never }), 'diff: wordDiff'],
    ['show decorate', (r) => tg.show(r, 'HEAD', { decorate: '' as never }), 'show: decorate'],
    ['commit trailer', (r) => tg.commit(r, { message: 'm', trailer: '' }), 'commit: trailer'],
    [
      'commit trailer item',
      (r) => tg.commit(r, { message: 'm', trailer: ['A: b', ''] }),
      'commit: trailer must not be empty',
    ],
    [
      'commit cleanup',
      (r) => tg.commit(r, { message: 'm', cleanup: '' as never }),
      'commit: cleanup must not be empty',
    ],
    [
      'commit untrackedFiles',
      (r) => tg.commit(r, { message: 'm', untrackedFiles: '' as never }),
      'commit: untrackedFiles must be',
    ],
    ['switch conflict', (r) => tg.switch(r, 'topic', { conflict: '' as never }), 'switch:'],
    ['restore conflict', (r) => tg.restore(r, 'a', { conflict: '' as never }), 'restore:'],
    [
      'merge cleanup',
      (r) => tg.merge(r, 'topic', { cleanup: '' as never }),
      'merge: cleanup must not',
    ],
    ['pull cleanup', (r) => tg.pull(r, { cleanup: '' }), 'pull: cleanup must not be empty'],
    ['fetch filter', (r) => tg.fetch(r, { filter: '' }), 'fetch: filter must not be empty'],
    ['fetch shallowExclude', (r) => tg.fetch(r, { shallowExclude: '' }), 'fetch: shallowExclude'],
    [
      'pull shallowExclude item',
      (r) => tg.pull(r, { shallowExclude: ['v1', ''] }),
      'pull: shallowExclude must not be empty',
    ],
    [
      'cherryPick cleanup',
      (r) => tg.cherryPick(r, 'topic', { cleanup: '' as never }),
      'cherryPick: cleanup must not be empty',
    ],
    ['revert cleanup', (r) => tg.revert(r, 'HEAD', { cleanup: '' as never }), 'revert: cleanup'],
    [
      'tagCreate cleanup',
      (r) => tg.tagCreate(r, 'v1', { message: 'm', cleanup: '' as never }),
      'tagCreate: cleanup must not be empty',
    ],
    [
      'tagCreate trailer item',
      (r) => tg.tagCreate(r, 'v1', { message: 'm', trailer: ['A: b', ''] }),
      'tagCreate: trailer must not be empty',
    ],
    [
      'tagCreate trailer',
      (r) => tg.tagCreate(r, 'v1', { message: 'm', trailer: '' }),
      'tagCreate:',
    ],
    [
      'commit non-string trailer item',
      (r) => tg.commit(r, { message: 'm', trailer: [1 as never] }),
      'commit: trailer must be a string',
    ],
    [
      'fetch null filter',
      (r) => tg.fetch(r, { filter: null as never }),
      'fetch: filter must be a string',
    ],
    [
      'rebase whitespace',
      (r) => tg.rebase(r, { upstream: 'main', whitespace: '' }),
      'rebase: whitespace must not be empty',
    ],
    [
      'checkout conflict',
      (r) => tg.checkout(r, 'topic', { conflict: '' as never }),
      'checkout: conflict must not be empty',
    ],
    [
      'configGetRaw type',
      (r) => tg.configGetRaw(r, 'core.bare', { type: '' as never }),
      'configGet: type must not be empty',
    ],
  ];

  for (const [name, call, message] of refused) {
    it(`refuses ${name} before running Git`, async () => {
      const calls: string[][] = [];
      const repo = createWorktreeRepo(new CliRunner(recording(calls)), '/repo');
      await expect(call(repo)).rejects.toThrow(message);
      expect(calls).toEqual([]);
    });
  }

  it('still passes the values of the types', async () => {
    const last = async (call: (repo: WorktreeRepo) => Promise<unknown>) =>
      (await argvOf(call)).at(-1) ?? [];
    expect(await last((r) => tg.pull(r, { rebase: 'no' }))).toContain('--no-rebase');
    const noRebase = await last((r) => tg.pull(r, { rebase: false }));
    expect(noRebase).not.toContain('--rebase');
    expect(noRebase).not.toContain('--no-rebase');
    expect(await last((r) => tg.pull(r, { recurseSubmodules: 'on-demand' }))).toContain(
      '--recurse-submodules=on-demand',
    );
    expect(await last((r) => tg.merge(r, 'topic', { log: 3 }))).toContain('--log=3');
    expect(await last((r) => tg.merge(r, 'topic', { gpgSign: 'ABC' }))).toContain('-SABC');
    expect(await last((r) => tg.commit(r, { message: 'm', gpgSign: 'ABC' }))).toContain('-SABC');
    expect(await last((r) => tg.commit(r, { message: 'm', gpgSign: true }))).toContain('-S');
    expect(await last((r) => tg.commit(r, { message: 'm', gpgSign: 'no' }))).toContain(
      '--no-gpg-sign',
    );
    const commitUnsigned = await last((r) => tg.commit(r, { message: 'm', gpgSign: false }));
    expect(commitUnsigned).not.toContain('-S');
    expect(commitUnsigned).not.toContain('--no-gpg-sign');
    const unsigned = await last((r) => tg.merge(r, 'topic', { gpgSign: false }));
    expect(unsigned).not.toContain('-S');
    expect(unsigned).not.toContain('--no-gpg-sign');
    expect(await last((r) => tg.push(r, { signed: 'if-asked' }))).toContain('--signed=if-asked');
    expect(await last((r) => tg.push(r, { recurseSubmodules: 'check' }))).toContain(
      '--recurse-submodules=check',
    );
    expect(await last((r) => tg.diff(r, undefined, { detectRenames: '50%' }))).toContain('-M50%');
    expect(await last((r) => tg.status(r, { findRenames: 50 }))).toContain('--find-renames=50%');
    expect(await last((r) => tg.lfsPull(r, { remote: 'origin', include: ['*.bin'] }))).toEqual(
      expect.arrayContaining(['origin', '--include', '*.bin']),
    );
    expect(await last((r) => tg.commit(r, { message: 'm', untrackedFiles: 'no' }))).toContain(
      '--untracked-files=no',
    );
    expect(await last((r) => tg.fetch(r, { filter: 'blob:none', shallowExclude: [] }))).toContain(
      '--filter=blob:none',
    );
  });
});

describe('values that cannot be printed as JSON', () => {
  it('shows a number or boolean value outside the type in the error', async () => {
    await expect(argvOf((r: WorktreeRepo) => tg.pull(r, { gpgSign: 1 as never }))).rejects.toThrow(
      '(got 1).',
    );
    await expect(argvOf((r: WorktreeRepo) => tg.pull(r, { rebase: 0 as never }))).rejects.toThrow(
      '(got 0).',
    );
  });

  it.each([
    ['merge ff', (r: WorktreeRepo) => tg.merge(r, 'topic', { ff: 1n as never }), 'merge: ff'],
    ['pull ff', (r: WorktreeRepo) => tg.pull(r, { ff: 1n as never }), 'pull: ff'],
    [
      'remoteAdd mirror',
      (r: WorktreeRepo) => tg.remoteAdd(r, 'up', '../up.git', { mirror: 1n as never }),
      'remoteAdd: mirror',
    ],
  ])('names a BigInt value in %s', async (_name, call, prefix) => {
    await expect(argvOf(call)).rejects.toThrow(`${prefix} must be`);
    await expect(argvOf(call)).rejects.toThrow('(got 1n).');
  });
});

describe('empty values in context-level functions', () => {
  it.each([
    [
      'clone shallowExclude',
      (git: tg.GitContext) =>
        tg.clone(git, '../up.git', '/tmp/type-git-dropped/clone', { shallowExclude: '' }),
      'clone: shallowExclude must not be empty',
    ],
    [
      'clone shallowExclude item',
      (git: tg.GitContext) =>
        tg.clone(git, '../up.git', '/tmp/type-git-dropped/clone', { shallowExclude: ['v1', ''] }),
      'clone: shallowExclude must not be empty',
    ],
    [
      'globalConfigGetRaw type',
      (git: tg.GitContext) => tg.globalConfigGetRaw(git, 'core.bare', { type: '' as never }),
      'configGet: type must not be empty',
    ],
  ])('refuses %s before Git runs', async (_name, call, message) => {
    const calls: string[][] = [];
    await expect(call({ runtime: recording(calls) })).rejects.toThrow(message);
    expect(calls).toEqual([]);
  });
});
