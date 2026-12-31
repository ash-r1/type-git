/**
 * Transport options of fetch, pull and clone against real Git: server options, negotiation tips,
 * refmap, auto maintenance and clone's revision, ref format and bundle URI, and empty values
 * that reach Git as they would from the command line.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { CloneOpts } from '../core/git.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { fetch } from './fetch.js';
import { clone as cloneRepo } from './git/clone.js';
import { merge } from './merge.js';
import { pull } from './pull.js';
import { push } from './push.js';
import { rebase } from './rebase.js';
import { raw } from './repository.js';

const [major = 0, minor = 0] = (
  /(\d+)\.(\d+)/.exec(execFileSync('git', ['--version'], { encoding: 'utf8' })) ?? []
)
  .slice(1)
  .map(Number);
const atLeast = (wantMajor: number, wantMinor: number): boolean =>
  major > wantMajor || (major === wantMajor && minor >= wantMinor);

describe('transport options', () => {
  let tempDir: string;
  let git: GitContext;
  let upstream: WorktreeRepo;
  let url: string;
  let counter = 0;

  async function clone(opts: CloneOpts = {}): Promise<WorktreeRepo> {
    counter += 1;
    return (await cloneRepo(git, url, join(tempDir, `clone-${counter}`), opts)) as WorktreeRepo;
  }

  async function revParse(repo: WorktreeRepo, rev: string): Promise<string | undefined> {
    const result = await raw(repo, ['rev-parse', '--verify', '--quiet', rev]);
    return result.exitCode === 0 ? result.stdout.trim() : undefined;
  }

  async function commit(repo: WorktreeRepo, message: string): Promise<string> {
    const result = await raw(repo, ['commit', '--allow-empty', '-m', message]);
    if (result.exitCode !== 0) {
      throw new Error(`commit failed: ${result.stderr}`);
    }
    return (await revParse(repo, 'HEAD'))!;
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-transport-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = {
      HOME: tempDir,
      XDG_CONFIG_HOME: join(tempDir, 'xdg'),
      GIT_CONFIG_NOSYSTEM: '1',
    };
    await writeFile(
      join(tempDir, '.gitconfig'),
      // Server options need protocol v2, which Git before 2.26 does not use by default.
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n' +
        '[gc]\n\tauto = 0\n[protocol]\n\tversion = 2\n',
    );
    git = { runtime: createNodeAdapters(), env };
    upstream = (await initRepo(git, join(tempDir, 'upstream'), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await commit(upstream, 'one');
    await raw(upstream, ['tag', 'v1']);
    url = pathToFileURL(upstream.workdir).href;
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  describe('fetch', () => {
    it('keeps remote-tracking refs with an empty refmap', async () => {
      const repo = await clone();
      const before = await revParse(repo, 'refs/remotes/origin/main');
      const tip = await commit(upstream, 'fetch-refmap');
      await fetch(repo, { remote: 'origin', refspec: 'main', refmap: '' });
      expect(await revParse(repo, 'refs/remotes/origin/main')).toBe(before);
      expect(await revParse(repo, 'FETCH_HEAD')).toBe(tip);

      await fetch(repo, {
        remote: 'origin',
        refspec: 'main',
        refmap: '+refs/heads/*:refs/remotes/mirror/*',
      });
      expect(await revParse(repo, 'refs/remotes/mirror/main')).toBe(tip);
    });

    it('refuses refmap without a refspec', async () => {
      const repo = await clone();
      await expect(fetch(repo, { remote: 'origin', refmap: '' } as never)).rejects.toThrow(
        /refmap/,
      );
    });

    it('passes negotiation tips, server options and auto maintenance', async () => {
      const repo = await clone();
      const tip = await commit(upstream, 'fetch-negotiation');
      await fetch(repo, {
        remote: 'origin',
        negotiationTip: ['refs/remotes/origin/*', 'HEAD'],
        serverOption: ['a=1', 'b'],
        showForcedUpdates: true,
        autoMaintenance: false,
      });
      expect(await revParse(repo, 'refs/remotes/origin/main')).toBe(tip);
    });

    it('refuses empty negotiation tips and multi-line server options', async () => {
      const repo = await clone();
      await expect(fetch(repo, { remote: 'origin', negotiationTip: '' })).rejects.toThrow(
        /negotiationTip/,
      );
      await expect(fetch(repo, { remote: 'origin', serverOption: 'a\nb' })).rejects.toThrow(
        /serverOption|line feed/,
      );
    });
  });

  describe('pull', () => {
    it('keeps remote-tracking refs with an empty refmap', async () => {
      const repo = await clone();
      const before = await revParse(repo, 'refs/remotes/origin/main');
      const tip = await commit(upstream, 'pull-refmap');
      await pull(repo, {
        remote: 'origin',
        branch: 'main',
        refmap: '',
        ff: 'only',
        // pull passes these on from Git 2.27.
        ...(atLeast(2, 27) ? { negotiationTip: 'HEAD', serverOption: 'a=1' } : {}),
        showForcedUpdates: false,
      });
      expect(await revParse(repo, 'HEAD')).toBe(tip);
      expect(await revParse(repo, 'refs/remotes/origin/main')).toBe(before);
    });

    it('refuses refmap without a branch and empty negotiation tips', async () => {
      const repo = await clone();
      await expect(pull(repo, { remote: 'origin', refmap: '' } as never)).rejects.toThrow(/refmap/);
      await expect(
        pull(repo, { remote: 'origin', branch: 'main', negotiationTip: [''] }),
      ).rejects.toThrow(/negotiationTip/);
    });
  });

  describe('clone', () => {
    it.skipIf(!atLeast(2, 49))('clones a single revision with a detached HEAD', async () => {
      const tip = await revParse(upstream, 'v1');
      const repo = await clone({ revision: 'refs/tags/v1' });
      expect(await revParse(repo, 'HEAD')).toBe(tip);
      expect((await raw(repo, ['symbolic-ref', '-q', 'HEAD'])).exitCode).not.toBe(0);
      expect((await raw(repo, ['for-each-ref'])).stdout).toBe('');
    });

    it('refuses revision with branch or mirror, and empty values', async () => {
      await expect(clone({ revision: 'main', branch: 'main' } as never)).rejects.toThrow(
        /revision/,
      );
      await expect(clone({ revision: 'main', mirror: true } as never)).rejects.toThrow(/revision/);
      await expect(clone({ revision: '' })).rejects.toThrow(/revision/);
      await expect(clone({ bundleUri: '' })).rejects.toThrow(/bundleUri/);
      await expect(clone({ reference: '' })).rejects.toThrow(/reference/);
      await expect(clone({ separateGitDir: '' })).rejects.toThrow(/separateGitDir/);
      await expect(clone({ refFormat: 'bogus' as never })).rejects.toThrow(/refFormat/);
      await expect(clone({ bundleUri: url, depth: 1 } as never)).rejects.toThrow(/bundleUri/);
      await expect(clone({ serverOption: ['a\nb'] })).rejects.toThrow(/serverOption|line feed/);
    });

    it.skipIf(!atLeast(2, 45))('creates the files ref format', async () => {
      const repo = await clone({ refFormat: 'files' });
      expect((await raw(repo, ['rev-parse', '--show-ref-format'])).stdout.trim()).toBe('files');
    });

    it.skipIf(!atLeast(2, 38))('downloads a bundle before fetching', async () => {
      const bundle = join(tempDir, 'upstream.bundle');
      await raw(upstream, ['bundle', 'create', bundle, '--all']);
      // A plain path: Git copies non-HTTP URIs as files, and a failed download only warns.
      const repo = await clone({ bundleUri: bundle });
      const refs = (await raw(repo, ['for-each-ref', '--format=%(refname)', 'refs/bundles/']))
        .stdout;
      expect(refs).toMatch(/^refs\/bundles\//m);
    });

    it('sends server options', async () => {
      const repo = await clone({ serverOption: ['a=1', 'b'] });
      expect(await revParse(repo, 'HEAD')).toBe(await revParse(upstream, 'main'));
    });
  });

  describe('empty values reach Git', () => {
    /** Git's own failure, not a refusal before Git runs. */
    async function gitFails(promise: Promise<unknown>, message: RegExp): Promise<void> {
      const error = await promise.then(
        () => undefined,
        (caught: unknown) => caught,
      );
      expect(error).toBeInstanceOf(GitError);
      expect(error).not.toBeInstanceOf(GitArgumentError);
      expect(String((error as GitError).context.stderr)).toMatch(message);
    }

    it('passes an empty shallowSince, which Git reads as now', async () => {
      // Git reads an empty date as now, so with only older commits it selects none and fails.
      const old = (await initRepo(git, join(tempDir, 'old-upstream'), {
        initialBranch: 'main',
      })) as WorktreeRepo;
      const date = '2001-01-01T00:00:00Z';
      await raw(old, ['commit', '--allow-empty', '-m', 'old'], {
        env: { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      });
      const oldUrl = pathToFileURL(old.workdir).href;
      const shallow = /no commits selected for shallow requests/;
      counter += 1;
      await gitFails(
        cloneRepo(git, oldUrl, join(tempDir, `clone-${counter}`), { shallowSince: '' }),
        shallow,
      );
      counter += 1;
      const repo = (await cloneRepo(
        git,
        oldUrl,
        join(tempDir, `clone-${counter}`),
      )) as WorktreeRepo;
      await gitFails(fetch(repo, { shallowSince: '' }), shallow);
      // Git before 2.26 has no pull --shallow-since and refuses the option itself.
      await gitFails(pull(repo, { shallowSince: '' }), /no commits selected|shallow-since/);
      expect((await raw(repo, ['rev-parse', '--is-shallow-repository'])).stdout.trim()).toBe(
        'false',
      );
      // A value outside the type is refused rather than sent as the word "null".
      await expect(fetch(repo, { shallowSince: null } as never)).rejects.toThrow(GitArgumentError);
      await expect(pull(repo, { shallowSince: null } as never)).rejects.toThrow(GitArgumentError);
    });

    it('passes an empty fetch refspec, which fetches only the remote HEAD', async () => {
      const repo = await clone();
      const tracked = await revParse(repo, 'refs/remotes/origin/main');
      const tip = await commit(upstream, 'empty-refspec');
      await fetch(repo, { remote: 'origin', refspec: '' });
      expect(await revParse(repo, 'FETCH_HEAD')).toBe(tip);
      // Without a refspec Git would have updated the remote-tracking branch too.
      expect(await revParse(repo, 'refs/remotes/origin/main')).toBe(tracked);
      await pull(repo, { remote: 'origin', refspec: '' });
      expect(await revParse(repo, 'HEAD')).toBe(tip);
    });

    it('passes an empty push option, which a remote without push options refuses', async () => {
      const repo = await clone();
      await gitFails(
        push(repo, { remote: 'origin', refspec: 'HEAD:refs/heads/push-option', pushOption: '' }),
        /push options/,
      );
      expect(await revParse(upstream, 'refs/heads/push-option')).toBeUndefined();
    });

    it('passes an empty strategy option, which merge and pull refuse', async () => {
      const repo = await clone();
      await commit(upstream, 'strategy-upstream');
      // Not an empty commit: rebase drops those, and Git before 2.26 then has nothing to do.
      await writeFile(join(repo.workdir, 'local.txt'), 'local\n');
      await raw(repo, ['add', 'local.txt']);
      await commit(repo, 'strategy-local');
      await fetch(repo);
      const head = await revParse(repo, 'HEAD');
      await gitFails(
        merge(repo, 'origin/main', { strategyOption: '' }),
        /unknown strategy option|Unknown option for merge-recursive/,
      );
      await gitFails(
        pull(repo, { remote: 'origin', branch: 'main', rebase: 'no', strategyOption: '' }),
        /unknown strategy option|Unknown option for merge-recursive/,
      );
      expect(await revParse(repo, 'HEAD')).toBe(head);
      // Rebase's merge backend accepts it.
      await rebase(repo, { upstream: 'origin/main', strategyOption: '' });
      expect(await revParse(repo, 'HEAD~1')).toBe(await revParse(repo, 'origin/main'));
    });
  });
});
