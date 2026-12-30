/**
 * Regression tests for option injection through convenience-API operands.
 *
 * A remote, URL, ref, or path that starts with `-` used to reach Git as an
 * option, so `--upload-pack=<cmd>` ran a command and `--output=<file>` wrote a
 * file. These tests use a marker file to prove nothing ran.
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import { checkedOperands } from '../core/operands.js';
import type { BareRepo, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { checkedPathList } from '../functions/shared.js';

describe('convenience APIs reject option-like operands', () => {
  let git: GitContext;
  let tempDir: string;
  let upstream: string;
  let repo: WorktreeRepo;
  let bare: BareRepo;
  let marker: string;

  const uploadPack = () => `--upload-pack=touch ${marker};git-upload-pack`;
  const receivePack = () => `--receive-pack=touch ${marker};git-receive-pack`;
  const output = () => `--output=${marker}`;

  beforeAll(async () => {
    git = { runtime: createNodeAdapters() };
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-operand-'));
    marker = join(tempDir, 'pwned');
    upstream = join(tempDir, 'upstream');
    execFileSync('git', ['init', '-q', upstream]);
    execFileSync('git', [
      '-C',
      upstream,
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'initial',
    ]);
    const workdir = join(tempDir, 'work');
    execFileSync('git', ['clone', '-q', upstream, workdir]);
    repo = (await tg.openRepo(git, workdir)) as WorktreeRepo;
    const bareDir = join(tempDir, 'bare.git');
    execFileSync('git', ['clone', '-q', '--bare', upstream, bareDir]);
    bare = (await tg.openBareRepo(git, bareDir)) as BareRepo;
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function expectRejected(call: () => Promise<unknown>): Promise<void> {
    await expect(call()).rejects.toBeInstanceOf(GitArgumentError);
    expect(existsSync(marker)).toBe(false);
  }

  describe('command execution through transport options', () => {
    it('clone rejects an option-like url', async () => {
      await expectRejected(() => tg.clone(git, uploadPack(), upstream));
    });

    it('clone rejects an option-like path', async () => {
      await expectRejected(() => tg.clone(git, upstream, uploadPack()));
    });

    it('lsRemote on a context rejects an option-like url', async () => {
      await expectRejected(() => tg.lsRemote(git, uploadPack()));
    });

    it('fetch rejects an option-like remote and refspec', async () => {
      await expectRejected(() => tg.fetch(repo, { remote: uploadPack() }));
      await expectRejected(() => tg.fetch(repo, { remote: 'origin', refspec: uploadPack() }));
      await expectRejected(() =>
        tg.fetch(repo, { remote: 'origin', refspec: ['main', uploadPack()] }),
      );
    });

    it('pull rejects an option-like remote and branch', async () => {
      await expectRejected(() => tg.pull(repo, { remote: uploadPack() }));
      await expectRejected(() => tg.pull(repo, { remote: 'origin', branch: uploadPack() }));
    });

    it('push rejects an option-like remote and refspec', async () => {
      await expectRejected(() => tg.push(repo, { remote: receivePack() }));
      await expectRejected(() => tg.push(repo, { remote: 'origin', refspec: receivePack() }));
    });

    it('lsRemote on a repository rejects an option-like remote', async () => {
      await expectRejected(() => tg.lsRemote(repo, uploadPack()));
    });

    it('remoteAdd and remoteSetUrl reject option-like operands', async () => {
      await expectRejected(() => tg.remoteAdd(repo, uploadPack(), upstream));
      await expectRejected(() => tg.remoteAdd(repo, 'other', uploadPack()));
      await expectRejected(() => tg.remoteSetUrl(repo, 'origin', uploadPack()));
    });

    it('submoduleAdd rejects an option-like url', async () => {
      await expectRejected(() => tg.submoduleAdd(repo, uploadPack(), 'sub'));
    });

    it('rebase rejects an option-like upstream', async () => {
      await expectRejected(() => tg.rebase(repo, { upstream: `--exec=touch ${marker}` }));
    });

    it('bare fetch, push, and lsRemote reject option-like remotes', async () => {
      await expectRejected(() => tg.fetch(bare, { remote: uploadPack() }));
      await expectRejected(() => tg.push(bare, { remote: receivePack() }));
      await expectRejected(() => tg.lsRemote(bare, uploadPack()));
    });
  });

  describe('file writes through output options', () => {
    it('log rejects an option-like ref', async () => {
      await expectRejected(() => tg.log(repo, { ref: output() }));
    });

    it('diff rejects an option-like target', async () => {
      await expectRejected(() => tg.diff(repo, output()));
    });

    it('show rejects an option-like object', async () => {
      await expectRejected(() => tg.show(repo, output()));
    });
  });

  describe('refs and names', () => {
    it.each([
      ['checkout', (r: WorktreeRepo) => tg.checkout(r, '--orphan=x')],
      ['switch', (r: WorktreeRepo) => tg.switch(r, '--orphan=x')],
      ['merge', (r: WorktreeRepo) => tg.merge(r, '--no-verify')],
      ['reset', (r: WorktreeRepo) => tg.reset(r, '--hard')],
      // @ts-expect-error -- the literal branch name is refused in the types too.
      ['branchCreate', (r: WorktreeRepo) => tg.branchCreate(r, '--force')],
      ['branchDelete', (r: WorktreeRepo) => tg.branchDelete(r, '--all')],
      ['branchDeleteEx', (r: WorktreeRepo) => tg.branchDeleteEx(r, '--all')],
      ['tagCreate', (r: WorktreeRepo) => tg.tagCreate(r, '--force')],
      ['cherryPick', (r: WorktreeRepo) => tg.cherryPick(r, '--no-verify')],
      ['revert', (r: WorktreeRepo) => tg.revert(r, '--no-verify')],
      ['revParse', (r: WorktreeRepo) => tg.revParse(r, '--git-dir')],
      ['mv', (r: WorktreeRepo) => tg.mv(r, '--force', 'x')],
    ])('%s rejects an option-like operand', async (_name, call) => {
      await expectRejected(() => call(repo));
    });

    it.each([
      // @ts-expect-error -- the literal branch name is refused in the types too.
      ['branchRename', (r: WorktreeRepo) => tg.branchRename(r, 'main', '--force')],
      // @ts-expect-error -- the literal branch name is refused in the types too.
      ['branchCopy', (r: WorktreeRepo) => tg.branchCopy(r, 'main', '--force')],
      ['branchUnsetUpstream', (r: WorktreeRepo) => tg.branchUnsetUpstream(r, '--track')],
      [
        'checkout startPoint',
        (r: WorktreeRepo) => tg.checkout(r, 'x', { createBranch: true, startPoint: '--orphan=y' }),
      ],
      [
        'switch startPoint',
        (r: WorktreeRepo) => tg.switch(r, 'x', { create: true, startPoint: '--orphan=y' }),
      ],
      ['tagList pattern', (r: WorktreeRepo) => tg.tagList(r, { pattern: '--contains=HEAD' })],
      ['remoteRename', (r: WorktreeRepo) => tg.remoteRename(r, 'origin', '--progress')],
      ['remoteUpdate', (r: WorktreeRepo) => tg.remoteUpdate(r, ['--prune'])],
      ['remoteSetBranches', (r: WorktreeRepo) => tg.remoteSetBranches(r, 'origin', ['--add'])],
      ['worktreeAdd', (r: WorktreeRepo) => tg.worktreeAdd(r, '--detach')],
      ['submoduleDeinit', (r: WorktreeRepo) => tg.submoduleDeinit(r, '--all')],
      ['lfsPreUpload remote', (r: WorktreeRepo) => tg.lfsPreUpload(r, { remote: '--dry-run' })],
      ['lfsPreUpload oids', (r: WorktreeRepo) => tg.lfsPreUpload(r, { oids: ['--dry-run'] })],
      ['lfsPreDownload remote', (r: WorktreeRepo) => tg.lfsPreDownload(r, { remote: '--all' })],
      ['lfsPreDownload ref', (r: WorktreeRepo) => tg.lfsPreDownload(r, { ref: '--all' })],
      ['lfsLsFiles ref', (r: WorktreeRepo) => tg.lfsLsFiles(r, { ref: '--branches' })],
      [
        'lfsLsFiles ref with a line feed',
        (r: WorktreeRepo) => tg.lfsLsFiles(r, { ref: 'HEAD\n--branches', deleted: true }),
      ],
    ])('%s rejects an option-like operand', async (_name, call) => {
      await expectRejected(() => call(repo));
    });

    it('config APIs reject an option-like key', async () => {
      await expectRejected(() => tg.configSetRaw(repo, '--file=/tmp/x', 'value'));
      await expectRejected(() => tg.configGetRaw(repo, `--file=${marker}`));
      await expectRejected(() => tg.configUnsetRaw(repo, '--global'));
      await expectRejected(() => tg.globalConfigSetRaw(git, '--file=/tmp/x', 'value'));
      await expectRejected(() => tg.globalConfigGetRaw(git, `--file=${marker}`));
    });
  });

  describe('values that are not strings', () => {
    /** Values whose text, once converted to a string, would start with '-'. */
    const nonStrings = (word: string): unknown[] => [
      [word],
      { toString: () => word },
      new String(word),
    ];
    const as = (value: unknown): string => value as string;

    it('transport operands refuse them', async () => {
      for (const value of nonStrings(uploadPack())) {
        await expectRejected(() => tg.fetch(repo, { remote: as(value) }));
        await expectRejected(() => tg.fetch(repo, { remote: 'origin', refspec: as(value) }));
        await expectRejected(() => tg.fetch(repo, { remote: 'origin', refspec: [as(value)] }));
        await expectRejected(() => tg.pull(repo, { remote: as(value) }));
        await expectRejected(() => tg.lsRemote(repo, as(value)));
        await expectRejected(() => tg.lsRemote(git, as(value)));
        await expectRejected(() => tg.clone(git, as(value), join(tempDir, 'c')));
        await expectRejected(() => tg.fetch(bare, { remote: as(value) }));
      }
      for (const value of nonStrings(receivePack())) {
        await expectRejected(() => tg.push(repo, { remote: as(value) }));
      }
    });

    it('revision operands refuse them', async () => {
      for (const value of nonStrings(output())) {
        await expectRejected(() => tg.log(repo, { ref: as(value) }));
        await expectRejected(() => tg.show(repo, as(value)));
        await expectRejected(() => tg.diff(repo, as(value)));
        await expectRejected(() => tg.lfsPreDownload(repo, { ref: as(value) }));
      }
    });

    it('a list given as a string is refused instead of split into characters', async () => {
      await expectRejected(() => tg.remoteUpdate(repo, 'origin' as unknown as string[]));
    });

    it('list checks return the strings they checked', () => {
      /** A one-element list whose element reads `first`, then `later` on every other read. */
      const changing = (first: string, later: string): string[] => {
        let reads = 0;
        const list: string[] = [];
        Object.defineProperty(list, 0, {
          enumerable: true,
          get: () => (reads++ === 0 ? first : later),
        });
        return list;
      };
      expect(checkedOperands('fetch', 'refspec', changing('main', output()))).toEqual(['main']);
      expect(checkedPathList('add', 'paths', changing('a.txt', 'b\0'))).toEqual(['a.txt']);
    });

    it('raw() refuses an argv word that is not a string', async () => {
      for (const value of [...nonStrings(output()), 1, null, undefined]) {
        await expectRejected(() => tg.raw(repo, ['log', as(value)]));
        await expectRejected(() => tg.raw(git, ['ls-remote', as(value)]));
      }
    });
  });

  describe('legitimate values still work', () => {
    it('configSet and config.add store a value that starts with "-"', async () => {
      await tg.configSet(repo, 'user.name', '-1');
      expect(await tg.configGet(repo, 'user.name')).toBe('-1');
      await tg.configAdd(repo, 'user.name', '-2');
      expect(await tg.configGetAll(repo, 'user.name')).toEqual(
        expect.arrayContaining(['-1', '-2']),
      );
    });

    it('configSetRaw stores a value that starts with "-"', async () => {
      await tg.configSetRaw(repo, 'test.number', '-1');
      expect(await tg.configGetRaw(repo, 'test.number')).toBe('-1');
    });

    it('accepts special operands that do not start with an option prefix', async () => {
      const initial = await tg.branchCurrent(repo);
      await tg.branchCreate(repo, 'side');
      await tg.switch(repo, 'side');
      await tg.switch(repo, '-');
      expect(await tg.branchCurrent(repo)).toBe(initial);
      await tg.switch(repo, '@{-1}');
      expect(await tg.branchCurrent(repo)).toBe('side');
      await tg.fetch(repo, { remote: 'origin', refspec: '+refs/heads/*:refs/remotes/origin/*' });
      // Negative refspecs need Git 2.29+, so check the guard itself rather than fetching.
      const special = ['-', '^refs/heads/none', ':refs/heads/gone', '@{-1}', 'HEAD~1'];
      expect(checkedOperands('fetch', 'refspec', special)).toEqual(special);
    });

    it('fetch with a normal remote and refspec succeeds', async () => {
      await tg.fetch(repo, { remote: 'origin', refspec: 'HEAD' });
    });
  });

  describe('option names built from caller strings', () => {
    it('reset refuses a mode outside soft, mixed, hard, merge and keep', async () => {
      // The mode becomes `--<mode>`, so an unchecked string would name any reset option.
      for (const mode of [`pathspec-from-file=${marker}`, 'hard --quiet', 'HARD', '']) {
        await expectRejected(() => tg.reset(repo, undefined, { mode: mode as 'hard' }));
      }
      // A value that cannot be serialized still gets the same argument error.
      const circular: Record<string, unknown> = {};
      circular.self = circular;
      for (const mode of [circular, 1n, Symbol('hard')]) {
        await expectRejected(() => tg.reset(repo, undefined, { mode: mode as unknown as 'hard' }));
      }
    });

    it('reset accepts each documented mode', async () => {
      for (const mode of ['soft', 'mixed', 'hard', 'merge', 'keep'] as const) {
        await tg.reset(repo, 'HEAD', { mode });
      }
    });
  });
});
