/**
 * Options removed from the option types (Git's output for them cannot be returned typed) are
 * still refused at run time when an untyped caller passes them.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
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
    repo = await tg.init(git, join(root, 'repo'), { initialBranch: 'main' });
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
    ['add patch', () => tg.add(repo, ['x'], untyped({ patch: true }))],
    ['commit dryRun', () => tg.commit(repo, untyped({ message: 'm', dryRun: true }))],
    ['commit reeditMessage', () => tg.commit(repo, untyped({ reeditMessage: 'HEAD' }))],
    ['diff', () => tg.diff(repo, undefined, untyped({ noIndex: true }))],
    ['cherryPick', () => tg.cherryPick(repo, 'HEAD', untyped({ noVerify: true }))],
    ['rebase', () => tg.rebase(repo, untyped({ upstream: 'main', interactive: true }))],
    ['revert', () => tg.revert(repo, 'HEAD', untyped({ noVerify: true }))],
    ['lsRemote getUrl', () => tg.lsRemote(repo, untyped({ remote: 'origin', getUrl: true }))],
    ['lsRemote symref', () => tg.lsRemote(repo, untyped({ remote: 'origin', symref: true }))],
    ['configList', () => tg.configList(repo, untyped({ nameOnly: true }))],
    ['lfsLsFiles debug', () => tg.lfsLsFiles(repo, untyped({ debug: true }))],
    ['lfsLsFiles nameOnly', () => tg.lfsLsFiles(repo, untyped({ nameOnly: true }))],
    ['lfsStatus', () => tg.lfsStatus(repo, untyped({ porcelain: true }))],
  ])('%s refuses the removed option', async (_name, call) => {
    await expect(call()).rejects.toBeInstanceOf(GitArgumentError);
  });
});
