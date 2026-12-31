/**
 * Real-Git tests for `porcelain: true` on fetch and push: the ref updates each one returns,
 * the rejections read from the porcelain lines, and the refusal of fetch with submodules.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { parseFetchPorcelain, parsePushPorcelain } from '../core/transfer-porcelain.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { fetch } from './fetch.js';
import { clone } from './git/clone.js';
import { openBareRepo, openRepo } from './git/open.js';
import { version } from './git/version.js';
import { push } from './push.js';
import { raw } from './repository.js';

const OID = /^[0-9a-f]{40}$/;
const NON_FAST_FORWARD = /^(fetch first|non-fast-forward)$/;
const UNKNOWN_PORCELAIN = /unknown option .porcelain/;
const ABBREVIATED_FORCED = /^[0-9a-f]{7,}\.\.\.[0-9a-f]{7,}$/;

describe('fetch and push with porcelain', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;
  let fetchPorcelain = false;

  async function run(target: WorktreeRepo, argv: string[]): Promise<string> {
    const result = await raw(target, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  /** A bare remote holding `main` and two clones of it. */
  async function setup(): Promise<{ bare: string; a: WorktreeRepo; b: WorktreeRepo }> {
    counter += 1;
    const seed = (await initRepo(git, join(tempDir, `seed-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await writeFile(join(seed.workdir, 'f'), 'base\n');
    await run(seed, ['add', 'f']);
    await run(seed, ['commit', '-q', '-m', 'base']);
    const bare = join(tempDir, `bare-${counter}.git`);
    await run(seed, ['clone', '-q', '--bare', seed.workdir, bare]);
    const a = (await clone(git, bare, join(tempDir, `a-${counter}`))) as WorktreeRepo;
    const b = (await clone(git, bare, join(tempDir, `b-${counter}`))) as WorktreeRepo;
    return { bare, a, b };
  }

  async function commit(target: WorktreeRepo, content: string): Promise<string> {
    await writeFile(join(target.workdir, 'f'), content);
    await run(target, ['commit', '-q', '-am', content.trim()]);
    return run(target, ['rev-parse', 'HEAD']);
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-transfer-porcelain-'));
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
    // Git 2.41 added fetch --porcelain; older Git refuses it as an unknown option
    const [major = 0, minor = 0] = (await version(git)).split('.').map(Number);
    fetchPorcelain = major > 2 || (major === 2 && minor >= 41);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('push reports new, fast-forward, forced, deleted and up-to-date refs', async () => {
    const { bare, a } = await setup();
    const base = await run(a, ['rev-parse', 'HEAD']);
    await run(a, ['branch', 'side']);
    expect(await push(a, { remote: 'origin', refspec: 'side', porcelain: true })).toEqual([
      {
        url: bare,
        status: 'new',
        source: 'refs/heads/side',
        ref: 'refs/heads/side',
        summary: '[new branch]',
      },
    ]);
    const next = await commit(a, 'next\n');
    const updates = await push(a, { remote: 'origin', refspec: ['main', 'side'], porcelain: true });
    // Git prints the up-to-date refs before the updated ones (transport.c, print_push_status)
    expect(updates).toEqual([
      {
        url: bare,
        status: 'up-to-date',
        source: 'refs/heads/side',
        ref: 'refs/heads/side',
        summary: '[up to date]',
      },
      {
        url: bare,
        status: 'fast-forward',
        source: 'refs/heads/main',
        ref: 'refs/heads/main',
        summary: `${base.slice(0, 7)}..${next.slice(0, 7)}`,
      },
    ]);
    await run(a, ['reset', '-q', '--hard', base]);
    const [forced] = await push(a, {
      remote: 'origin',
      refspec: 'main',
      force: true,
      porcelain: true,
    });
    expect(forced).toMatchObject({ status: 'forced', ref: 'refs/heads/main' });
    expect(forced?.summary).toMatch(ABBREVIATED_FORCED);
    expect(forced?.reason).toBe('forced update');
    expect(await push(a, { remote: 'origin', refspec: ':side', porcelain: true })).toEqual([
      { url: bare, status: 'deleted', source: null, ref: 'refs/heads/side', summary: '[deleted]' },
    ]);
    // quiet keeps only Git's `Done`, so no ref is reported
    await run(a, ['tag', 'v1']);
    expect(
      await push(a, { remote: 'origin', refspec: 'v1', quiet: true, porcelain: true }),
    ).toEqual([]);
    // Without porcelain the result stays undefined
    expect(await push(a, { remote: 'origin', refspec: 'main' })).toBeUndefined();
  });

  it('push reports each push URL', async () => {
    const { bare, a } = await setup();
    const second = join(tempDir, `second-${counter}.git`);
    await run(a, ['clone', '-q', '--bare', bare, second]);
    await run(a, ['remote', 'set-url', '--add', '--push', 'origin', bare]);
    await run(a, ['remote', 'set-url', '--add', '--push', 'origin', second]);
    await commit(a, 'both\n');
    const updates = await push(a, { remote: 'origin', refspec: 'main', porcelain: true });
    expect(updates.map((update) => [update.url, update.status])).toEqual([
      [bare, 'fast-forward'],
      [second, 'fast-forward'],
    ]);
  });

  it('a rejected push still throws, with the rejection read from the porcelain lines', async () => {
    const { a, b } = await setup();
    await commit(a, 'a\n');
    await push(a);
    await commit(b, 'b\n');
    const error = await push(b, { remote: 'origin', refspec: 'main', porcelain: true }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).pushRejections()).toEqual([
      {
        ref: 'refs/heads/main',
        source: 'refs/heads/main',
        reason: expect.stringMatching(NON_FAST_FORWARD),
        remote: false,
      },
    ]);
    expect((error as GitError).isPushRejected()).toBe(true);
    expect(parsePushPorcelain((error as GitError).context.stdout ?? '')).toMatchObject([
      { status: 'rejected', ref: 'refs/heads/main', summary: '[rejected]' },
    ]);
  });

  it('a rejected push whose source holds a tab keeps the source whole', async () => {
    const { a, b } = await setup();
    await commit(a, 'a\n');
    await push(a);
    // `:/<text>` names the commit whose message matches; Git prints the source as spelled
    await commit(b, 'tab\there\n');
    const error = await push(b, {
      remote: 'origin',
      refspec: ':/tab\there:refs/heads/main',
      porcelain: true,
    }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect((error as GitError).pushRejections()).toEqual([
      {
        ref: 'refs/heads/main',
        source: ':/tab\there',
        reason: expect.stringMatching(NON_FAST_FORWARD),
        remote: false,
      },
    ]);
    expect((error as GitError).pushRefUpdates()).toMatchObject([
      { status: 'rejected', source: ':/tab\there', ref: 'refs/heads/main', summary: '[rejected]' },
    ]);
  });

  it('a rejected push whose source holds a ref name and a tab keeps the source whole', async () => {
    const { a, b } = await setup();
    await commit(a, 'a\n');
    await push(a);
    await commit(b, 'x:refs/heads/fake\tz\n');
    const error = await push(b, {
      remote: 'origin',
      refspec: ':/x:refs/heads/fake\tz:refs/heads/main',
      porcelain: true,
    }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect((error as GitError).pushRejections()).toMatchObject([
      { ref: 'refs/heads/main', source: ':/x:refs/heads/fake\tz' },
    ]);
    expect((error as GitError).pushRefUpdates()).toMatchObject([
      { status: 'rejected', source: ':/x:refs/heads/fake\tz', ref: 'refs/heads/main' },
    ]);
  });

  it('a push the remote hook declines reads as a remote rejection', async () => {
    const { bare, a } = await setup();
    const hook = join(bare, 'hooks', 'pre-receive');
    await writeFile(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    await commit(a, 'declined\n');
    const error = await push(a, { remote: 'origin', refspec: 'main', porcelain: true }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect((error as GitError).pushRejections()).toEqual([
      {
        ref: 'refs/heads/main',
        source: 'refs/heads/main',
        reason: 'pre-receive hook declined',
        remote: true,
      },
    ]);
  });

  it('fetch reports new, fast-forward, forced, tag and pruned refs', async (context) => {
    if (!fetchPorcelain) {
      context.skip();
    }
    const { a, b } = await setup();
    const old = await run(b, ['rev-parse', 'origin/main']);
    const next = await commit(a, 'next\n');
    await run(a, ['branch', 'side']);
    await run(a, ['tag', 'v1']);
    await push(a, { remote: 'origin', refspec: ['main', 'side', 'v1'] });
    const updates = await fetch(b, { porcelain: true });
    expect(updates).toEqual(
      expect.arrayContaining([
        { status: 'fast-forward', oldOid: old, newOid: next, ref: 'refs/remotes/origin/main' },
        { status: 'new', oldOid: null, newOid: next, ref: 'refs/remotes/origin/side' },
        { status: 'new', oldOid: null, newOid: next, ref: 'refs/tags/v1' },
      ]),
    );
    expect(updates).toHaveLength(3);
    // up-to-date refs only with verbose
    expect(await fetch(b, { porcelain: true })).toEqual([]);
    expect(await fetch(b, { porcelain: true, verbose: true })).toContainEqual({
      status: 'up-to-date',
      oldOid: next,
      newOid: next,
      ref: 'refs/remotes/origin/main',
    });
    await run(a, ['reset', '-q', '--hard', old]);
    const forced = await commit(a, 'forced\n');
    await push(a, { remote: 'origin', refspec: ['main', ':side'], force: true });
    await run(a, ['tag', '-f', 'v1', forced]);
    await push(a, { remote: 'origin', refspec: 'v1', force: true });
    const second = await fetch(b, { porcelain: true, prune: true, tags: true, force: true });
    expect(second).toEqual(
      expect.arrayContaining([
        { status: 'forced', oldOid: next, newOid: forced, ref: 'refs/remotes/origin/main' },
        { status: 'pruned', oldOid: next, newOid: null, ref: 'refs/remotes/origin/side' },
        { status: 'tag-updated', oldOid: next, newOid: forced, ref: 'refs/tags/v1' },
      ]),
    );
    expect(second.every((update) => update.oldOid === null || OID.test(update.oldOid))).toBe(true);
    // quiet reports nothing; without porcelain the result stays undefined
    expect(await fetch(b, { porcelain: true, quiet: true })).toEqual([]);
    expect(await fetch(b)).toBeUndefined();
  });

  it('fetch of a refspec without a destination reports FETCH_HEAD', async (context) => {
    if (!fetchPorcelain) {
      context.skip();
    }
    const { a, b } = await setup();
    const next = await commit(a, 'next\n');
    await push(a);
    // Git also updates the remote-tracking ref of the configured fetch refspec
    expect(await fetch(b, { remote: 'origin', refspec: 'main', porcelain: true })).toEqual([
      expect.objectContaining({ status: 'new', newOid: next, ref: 'FETCH_HEAD' }),
      expect.objectContaining({
        status: 'fast-forward',
        newOid: next,
        ref: 'refs/remotes/origin/main',
      }),
    ]);
  });

  it('fetch reports a ref whose name holds a non-ASCII space', async (context) => {
    if (!fetchPorcelain) {
      context.skip();
    }
    const { a, b } = await setup();
    const head = await commit(a, 'thin\n');
    await push(a, { remote: 'origin', refspec: 'HEAD:refs/heads/thin\u2009space' });
    expect(await fetch(b, { porcelain: true })).toEqual([
      expect.objectContaining({
        status: 'new',
        newOid: head,
        ref: 'refs/remotes/origin/thin\u2009space',
      }),
    ]);
  });

  it('fetch with porcelain throws the GitError of an older Git', async (context) => {
    if (fetchPorcelain) {
      context.skip();
    }
    const { b } = await setup();
    await expect(fetch(b, { porcelain: true })).rejects.toThrow(UNKNOWN_PORCELAIN);
  });

  it('fetch with porcelain refuses submodule recursion that Git refuses', async () => {
    const { b } = await setup();
    for (const recurseSubmodules of [true, 'yes', 'on-demand'] as const) {
      // @ts-expect-error -- Git refuses --porcelain with --recurse-submodules
      await expect(fetch(b, { porcelain: true, recurseSubmodules })).rejects.toThrow(
        GitArgumentError,
      );
    }
    if (fetchPorcelain) {
      expect(await fetch(b, { porcelain: true, recurseSubmodules: 'no' })).toEqual([]);
      expect(await fetch(b, { porcelain: true, recurseSubmodules: false })).toEqual([]);
    }
    expect(await fetch(b, { porcelain: false, recurseSubmodules: true })).toBeUndefined();
  });

  it('a partly rejected push keeps the pushed and rejected refs on the error', async () => {
    const { bare, a, b } = await setup();
    await commit(a, 'a\n');
    await push(a);
    const theirs = await commit(b, 'b\n');
    await run(b, ['branch', 'topic']);
    const error = await push(b, {
      remote: 'origin',
      refspec: ['main', 'topic'],
      porcelain: true,
    }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    const updates = (error as GitError).pushRefUpdates();
    expect(updates).toEqual(
      expect.arrayContaining([
        {
          url: bare,
          status: 'new',
          source: 'refs/heads/topic',
          ref: 'refs/heads/topic',
          summary: '[new branch]',
        },
        {
          url: bare,
          status: 'rejected',
          source: 'refs/heads/main',
          ref: 'refs/heads/main',
          summary: '[rejected]',
          reason: expect.stringMatching(NON_FAST_FORWARD),
        },
      ]),
    );
    expect(updates).toHaveLength(2);
    expect(await run(b, ['ls-remote', bare, 'refs/heads/topic'])).toContain(theirs);
    expect((error as GitError).fetchRefUpdates()).toEqual([]);
    // Without porcelain Git prints the status on stderr, and the error holds no ref lines
    const plain = await push(b, { remote: 'origin', refspec: 'main' }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect((plain as GitError).pushRejections()).toHaveLength(1);
    expect((plain as GitError).pushRefUpdates()).toEqual([]);
  });

  it('reads the porcelain lines of a bare repository and another Git binary name', async () => {
    const { bare, a, b } = await setup();
    await commit(a, 'a\n');
    await push(a);
    await commit(b, 'b\n');
    await run(b, ['branch', 'topic']);
    const mirror = join(tempDir, `mirror-${counter}.git`);
    await run(b, ['clone', '-q', '--bare', b.workdir, mirror]);
    // The absolute path of the selected Git, so argv[0] is not `git`
    const binary = join(await run(b, ['--exec-path']), 'git');
    const other: GitContext = { ...git, gitBinary: binary };
    const repo = await openBareRepo(other, mirror);
    const error = await push(repo, {
      remote: bare,
      refspec: ['main', 'topic'],
      porcelain: true,
    }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect((error as GitError).context.argv).toEqual(
      expect.arrayContaining([binary, '--git-dir', 'push', '--porcelain']),
    );
    expect((error as GitError).pushRejections()).toMatchObject([{ ref: 'refs/heads/main' }]);
    expect(
      (error as GitError).pushRefUpdates().map((update) => [update.ref, update.status]),
    ).toEqual(
      expect.arrayContaining([
        ['refs/heads/topic', 'new'],
        ['refs/heads/main', 'rejected'],
      ]),
    );
  });

  it('reads the porcelain lines when a bare -c http.extraHeader hides the rest of argv', async () => {
    const { a, b } = await setup();
    await commit(a, 'a\n');
    await push(a);
    await commit(b, 'b\n');
    await run(b, ['branch', 'topic']);
    const other = await openRepo({ ...git, configOverrides: ['http.extraHeader'] }, b.workdir);
    const error = await push(other as WorktreeRepo, {
      remote: 'origin',
      refspec: ['main', 'topic'],
      porcelain: true,
    }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    // Redaction hides every word after the bare key, the command word included
    expect((error as GitError).context.argv).not.toContain('push');
    expect((error as GitError).pushRejections()).toMatchObject([{ ref: 'refs/heads/main' }]);
    expect((error as GitError).pushRefUpdates()).toHaveLength(2);
    // A Proxy around the error reads the redacted argv, as the other checks do
    expect(new Proxy(error as GitError, {}).pushRefUpdates()).toEqual([]);
  });

  it('a partly rejected fetch keeps the updated and rejected refs on the error', async (context) => {
    if (!fetchPorcelain) {
      context.skip();
    }
    const { a, b } = await setup();
    await run(a, ['branch', 'side']);
    await push(a, { remote: 'origin', refspec: 'side' });
    await run(b, ['checkout', '-q', '-b', 'side', 'origin/main']);
    const local = await commit(b, 'local\n');
    await run(b, ['checkout', '-q', '--detach']);
    await run(a, ['checkout', '-q', 'side']);
    const side = await commit(a, 'side\n');
    await run(a, ['checkout', '-q', 'main']);
    const next = await commit(a, 'next\n');
    await push(a, { remote: 'origin', refspec: ['main', 'side'] });
    const error = await fetch(b, {
      remote: 'origin',
      refspec: ['main:refs/remotes/origin/main', 'side:refs/heads/side'],
      porcelain: true,
    }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).fetchRefUpdates()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: 'fast-forward',
          newOid: next,
          ref: 'refs/remotes/origin/main',
        }),
        { status: 'rejected', oldOid: local, newOid: side, ref: 'refs/heads/side' },
      ]),
    );
    expect((error as GitError).pushRefUpdates()).toEqual([]);
  });

  it('push reports a lease deletion and the rejections of a quiet push', async () => {
    const { bare, a, b } = await setup();
    await run(a, ['branch', 'gone']);
    await push(a, { remote: 'origin', refspec: 'gone' });
    expect(
      await push(a, {
        remote: 'origin',
        refspec: ':refs/heads/gone',
        forceWithLease: true,
        porcelain: true,
      }),
    ).toEqual([
      { url: bare, status: 'deleted', source: null, ref: 'refs/heads/gone', summary: '[deleted]' },
    ]);
    await commit(a, 'a\n');
    await push(a);
    await commit(b, 'b\n');
    const error = await push(b, {
      remote: 'origin',
      refspec: 'main',
      quiet: true,
      porcelain: true,
    }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect((error as GitError).pushRejections()).toMatchObject([
      { ref: 'refs/heads/main', remote: false },
    ]);
  });

  it('fetch skips the followRemoteHEAD notice Git prints on stdout', async (context) => {
    const [major = 0, minor = 0] = (await version(git)).split('.').map(Number);
    // remote.<name>.followRemoteHEAD came after fetch --porcelain; checked on 2.56 and 2.98
    if (!(major > 2 || (major === 2 && minor >= 56))) {
      context.skip();
    }
    const { bare, a, b } = await setup();
    await run(a, ['branch', 'other']);
    await push(a, { remote: 'origin', refspec: 'other' });
    await run(a, ['--git-dir', bare, 'symbolic-ref', 'HEAD', 'refs/heads/other']);
    await run(b, ['config', 'remote.origin.followRemoteHEAD', 'warn']);
    const result = await raw(b, ['fetch', '--porcelain']);
    expect(result.stdout).toContain("'HEAD' at 'origin'");
    const next = await commit(a, 'next\n');
    await push(a);
    expect(await fetch(b, { porcelain: true })).toEqual(
      expect.arrayContaining([expect.objectContaining({ status: 'fast-forward', newOid: next })]),
    );
  });

  it('fetch reads the ref lines of a parallel fetch from stderr', async (context) => {
    if (!fetchPorcelain) {
      context.skip();
    }
    const { bare, a, b } = await setup();
    await run(b, ['remote', 'add', 'second', bare]);
    const next = await commit(a, 'next\n');
    await push(a);
    const updates = await fetch(b, { all: true, jobs: 2, porcelain: true });
    expect(updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: 'fast-forward', ref: 'refs/remotes/origin/main' }),
        expect.objectContaining({ status: 'new', newOid: next, ref: 'refs/remotes/second/main' }),
      ]),
    );
  });

  it('reads the porcelain lines when the Git binary is named like a command', () => {
    const stdout = 'To /r\n!\trefs/heads/a:refs/heads/a\t[rejected] (fetch first)\nDone\n';
    const error = new GitError('NonZeroExit', 'failed', {
      argv: ['config', '-C', '/repo', 'push', '--porcelain'],
      stdout,
    });
    expect(error.pushRejections()).toMatchObject([{ ref: 'refs/heads/a', reason: 'fetch first' }]);
    expect(error.pushRefUpdates()).toMatchObject([{ status: 'rejected', ref: 'refs/heads/a' }]);
  });

  it('parsers skip lines they do not know and keep reasons whole', () => {
    expect(parseFetchPorcelain('? 1 2 refs/x\n', "'HEAD' at 'origin' is 'a'\n")).toEqual([]);
    const oid = 'a'.repeat(64);
    expect(parseFetchPorcelain(`* ${'0'.repeat(64)} ${oid} refs/tags/v1\r\n`)).toEqual([
      { status: 'new', oldOid: null, newOid: oid, ref: 'refs/tags/v1' },
    ]);
    expect(
      parsePushPorcelain(
        'To /r\r\n!\trefs/heads/a:refs/heads/a\t[remote rejected] (a\tb)\r\nDone\r\n',
      ),
    ).toMatchObject([{ status: 'rejected', reason: 'a\tb' }]);
    expect(
      parsePushPorcelain(
        'To /r\n!\trefs/heads/a:refs/heads/a\t[remote rejected] (hook said: no (really))\nDone\n',
      ),
    ).toEqual([
      {
        url: '/r',
        status: 'rejected',
        source: 'refs/heads/a',
        ref: 'refs/heads/a',
        summary: '[remote rejected]',
        reason: 'hook said: no (really)',
      },
    ]);
  });
});
