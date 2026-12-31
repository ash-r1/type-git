/**
 * Options removed from the option types (Git's output for them cannot be returned typed) are
 * still refused at run time when an untyped caller passes them.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';

describe('options removed from the types', () => {
  let root: string;
  let git: GitContext;
  let repo: WorktreeRepo;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-removed-options-'));
    git = { runtime: createNodeAdapters(), home: root, env: { GIT_CONFIG_NOSYSTEM: '1' } };
    repo = await initRepo(git, join(root, 'repo'), { initialBranch: 'main' });
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const untyped = (opts: Record<string, unknown>): never => opts as never;

  it.each([
    ['status', () => tg.status(repo, untyped({ verbose: true }))],
    ['log stat', () => tg.log(repo, untyped({ stat: true }))],
    ['log shortstat', () => tg.log(repo, untyped({ shortstat: true }))],
    ['log nameOnly', () => tg.log(repo, untyped({ nameOnly: true }))],
    ['log nameStatus', () => tg.log(repo, untyped({ nameStatus: true }))],
    ['fetch', () => tg.fetch(repo, untyped({ multiple: true }))],
    ['add interactive', () => tg.add(repo, ['x'], untyped({ interactive: true }))],
    ['status porcelain', () => tg.status(repo, untyped({ porcelain: 2 }))],
    ['status nullTerminated', () => tg.status(repo, untyped({ nullTerminated: true }))],
    ['add patch', () => tg.add(repo, ['x'], untyped({ patch: true }))],
    ['commit dryRun', () => tg.commit(repo, untyped({ message: 'm', dryRun: true }))],
    ['commit reeditMessage', () => tg.commit(repo, untyped({ reeditMessage: 'HEAD' }))],
    ['diff', () => tg.diff(repo, undefined, untyped({ noIndex: true }))],
    ['cherryPick', () => tg.cherryPick(repo, 'HEAD', untyped({ noVerify: true }))],
    ['rebase', () => tg.rebase(repo, untyped({ upstream: 'main', interactive: true }))],
    ['revert', () => tg.revert(repo, 'HEAD', untyped({ noVerify: true }))],
    ['lsRemote getUrl', () => tg.lsRemote(repo, 'origin', untyped({ getUrl: true }))],
    ['lsRemote symref', () => tg.lsRemote(repo, 'origin', untyped({ symref: true }))],
    [
      'lsRemote getUrl by URL',
      () => tg.lsRemote(git, 'https://example.invalid/r.git', untyped({ getUrl: true })),
    ],
    [
      'lsRemote symref by URL',
      () => tg.lsRemote(git, 'https://example.invalid/r.git', untyped({ symref: true })),
    ],
    ['configList', () => tg.configList(repo, untyped({ nameOnly: true }))],
    ['lfsLsFiles debug', () => tg.lfsLsFiles(repo, untyped({ debug: true }))],
    ['lfsLsFiles nameOnly', () => tg.lfsLsFiles(repo, untyped({ nameOnly: true }))],
    ['lfsStatus', () => tg.lfsStatus(repo, untyped({ porcelain: true }))],
    ['lfsCheckout include', () => tg.lfsCheckout(repo, undefined, untyped({ include: 'a' }))],
    ['lfsCheckout exclude', () => tg.lfsCheckout(repo, undefined, untyped({ exclude: 'a' }))],
    ['lfsMigrateImport object', () => tg.lfsMigrateImport(repo, untyped({ object: 'a' }))],
    ['lfsMigrateImport top', () => tg.lfsMigrateImport(repo, untyped({ top: 1 }))],
    ['lfsMigrateImport unit', () => tg.lfsMigrateImport(repo, untyped({ unit: 'kb' }))],
    ['lfsMigrateImport pointers', () => tg.lfsMigrateImport(repo, untyped({ pointers: 'follow' }))],
    [
      'lfsMigrateExport above',
      () => tg.lfsMigrateExport(repo, untyped({ include: 'a', above: 1 })),
    ],
    ['lfsMigrateExport top', () => tg.lfsMigrateExport(repo, untyped({ include: 'a', top: 1 }))],
    [
      'lfsMigrateExport unit',
      () => tg.lfsMigrateExport(repo, untyped({ include: 'a', unit: 'kb' })),
    ],
    [
      'lfsMigrateExport pointers',
      () => tg.lfsMigrateExport(repo, untyped({ include: 'a', pointers: 'follow' })),
    ],
    [
      'lfsMigrateExport fixup',
      () => tg.lfsMigrateExport(repo, untyped({ include: 'a', fixup: true })),
    ],
  ])('%s refuses the removed option', async (_name, call) => {
    const error = await call().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitArgumentError);
    // Refused by the option rule, not by an operand check that happens to throw first.
    expect((error as Error).message).toMatch(/\[\w+\.(unsupported|unknown-options)\]/);
  });

  it('lfsCheckout refuses a removed option with Git LFS disabled too', async () => {
    const noLfs = await tg.openRepo(git, repo.workdir, { lfs: 'disabled' });
    await expect(
      tg.lfsCheckout(noLfs as WorktreeRepo, undefined, untyped({ include: 'a' })),
    ).rejects.toBeInstanceOf(GitArgumentError);
  });
});
