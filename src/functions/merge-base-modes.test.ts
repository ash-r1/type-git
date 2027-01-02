/**
 * Real-Git tests for the merge-base modes: default with --all, --octopus, --independent and
 * --fork-point.
 */

import { chmod, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { mergeBaseForkPointEx } from './extended/merge-base.js';
import { openRepo } from './git/open.js';
import {
  mergeBase,
  mergeBaseForkPoint,
  mergeBaseIndependent,
  mergeBaseOctopus,
} from './merge-base.js';
import { raw } from './repository.js';

describe('merge-base modes', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;

  /** Runs a fixture command and fails loudly, so a broken fixture is not read as a result. */
  async function run(repo: WorktreeRepo, argv: string[]): Promise<string> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout.trim();
  }

  async function repository(): Promise<WorktreeRepo> {
    counter += 1;
    const repo = (await initRepo(git, join(tempDir, `repo-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    await run(repo, ['commit', '--allow-empty', '-m', 'root']);
    return repo;
  }

  async function commitOn(repo: WorktreeRepo, branch: string, message: string): Promise<string> {
    await run(repo, ['checkout', '-q', branch]);
    await run(repo, ['commit', '--allow-empty', '-m', message]);
    return await run(repo, ['rev-parse', 'HEAD']);
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-merge-base-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = { HOME: tempDir, XDG_CONFIG_HOME: join(tempDir, 'xdg'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('mergeBase returns one best ancestor, and all of them with all', async () => {
    const repo = await repository();
    // A criss-cross history has two best common ancestors.
    await run(repo, ['branch', 'b']);
    const a1 = await commitOn(repo, 'main', 'a1');
    const b1 = await commitOn(repo, 'b', 'b1');
    await run(repo, ['checkout', '-q', 'main']);
    await run(repo, ['merge', '-q', '--no-ff', '-m', 'a2', 'b~0']);
    await run(repo, ['checkout', '-q', 'b']);
    await run(repo, ['merge', '-q', '--no-ff', '-m', 'b2', a1]);

    const all = await mergeBase(repo, ['main', 'b'], { all: true });
    expect([...all].sort()).toEqual([a1, b1].sort());
    const one = await mergeBase(repo, ['main', 'b']);
    expect(one).toHaveLength(1);
    expect(all).toContain(one[0]);
  });

  it('mergeBase returns an empty array for unrelated histories', async () => {
    const repo = await repository();
    await run(repo, ['checkout', '-q', '--orphan', 'other']);
    await run(repo, ['commit', '--allow-empty', '-m', 'other root']);
    expect(await mergeBase(repo, ['main', 'other'])).toEqual([]);
    expect(await mergeBaseOctopus(repo, ['main', 'other'])).toEqual([]);
  });

  it('unrelated histories stay empty with trace output or a multi-line warning on stderr', async () => {
    const repo = await repository();
    await run(repo, ['checkout', '-q', '--orphan', 'other']);
    await run(repo, ['commit', '--allow-empty', '-m', 'other root']);
    const traced = (await openRepo(
      { ...git, env: { ...git.env, GIT_TRACE: '1' } },
      repo.workdir,
    )) as WorktreeRepo;
    expect(await mergeBase(traced, ['main', 'other'])).toEqual([]);
    // A branch named like an object name makes Git warn over several lines.
    const hex = await run(repo, ['rev-parse', 'main']);
    await run(repo, ['branch', hex, 'main']);
    expect(await mergeBase(repo, [hex, 'other'])).toEqual([]);
  });

  it('mergeBaseOctopus finds the ancestor of all the commits', async () => {
    const repo = await repository();
    const root = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['branch', 'b']);
    await run(repo, ['branch', 'c']);
    const a = await commitOn(repo, 'main', 'a');
    await commitOn(repo, 'b', 'b');
    await run(repo, ['checkout', '-q', 'c']);
    await run(repo, ['merge', '-q', '--no-ff', '-m', 'c', a]);
    // Pairwise, main and c share a; across b as well only the root is common.
    expect(await mergeBase(repo, ['main', 'c'])).toEqual([a]);
    expect(await mergeBaseOctopus(repo, ['main', 'b', 'c'])).toEqual([root]);
    expect(await mergeBaseOctopus(repo, ['main'])).toEqual([a]);
  });

  it('a stale alternates entry does not turn a found base into an error', async () => {
    const repo = await repository();
    const root = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['branch', 'topic']);
    const a = await commitOn(repo, 'main', 'a');
    await commitOn(repo, 'topic', 't');
    await writeFile(
      join(repo.workdir, '.git', 'objects', 'info', 'alternates'),
      `${join(tempDir, 'gone', 'objects')}\n`,
    );
    expect(await mergeBase(repo, ['main', 'topic'])).toEqual([root]);
    expect(await mergeBaseOctopus(repo, ['main', 'topic'])).toEqual([root]);
    expect(await mergeBaseForkPoint(repo, 'main', 'topic')).toBe(root);
    expect(await mergeBaseIndependent(repo, ['main', 'topic', root])).toHaveLength(2);
    expect(a).not.toBe(root);
    // Unrelated histories still answer "none".
    await run(repo, ['checkout', '-q', '--orphan', 'orph']);
    await run(repo, ['commit', '--allow-empty', '-m', 'orphan']);
    expect(await mergeBase(repo, ['main', 'orph'])).toEqual([]);
    expect(await mergeBaseOctopus(repo, ['main', 'orph'])).toEqual([]);
    expect(await mergeBaseForkPoint(repo, 'main', 'orph')).toBeUndefined();
  });

  it('a damaged commit-graph file does not turn a found base into an error', async () => {
    const repo = await repository();
    const root = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['branch', 'topic']);
    await commitOn(repo, 'main', 'a');
    await commitOn(repo, 'topic', 't');
    await writeFile(join(repo.workdir, '.git', 'objects', 'info', 'commit-graph'), 'x');
    expect(await mergeBase(repo, ['main', 'topic'])).toEqual([root]);
    expect(await mergeBaseOctopus(repo, ['main', 'topic'])).toEqual([root]);
    expect(await mergeBaseForkPoint(repo, 'main', 'topic')).toBe(root);
  });

  it('a commit Git cannot parse throws instead of listing a wrong base', async () => {
    const repo = await repository();
    let time = 1_700_000_000;
    const dated = async (argv: string[]): Promise<string> => {
      time += 100;
      const env = { GIT_COMMITTER_DATE: `${time} +0000`, GIT_AUTHOR_DATE: `${time} +0000` };
      const result = await raw(
        (await openRepo({ ...git, env: { ...git.env, ...env } }, repo.workdir)) as WorktreeRepo,
        argv,
      );
      if (result.exitCode !== 0) {
        throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
      }
      return result.stdout.trim();
    };
    const commit = async (message: string): Promise<string> => {
      await dated(['commit', '-q', '--allow-empty', '-m', message]);
      return await run(repo, ['rev-parse', 'HEAD']);
    };
    const r = await run(repo, ['rev-parse', 'HEAD']);
    const p = await commit('P');
    const q = await commit('Q');
    await commit('X1');
    const x = await commit('X');
    await run(repo, ['checkout', '-q', '-b', 'y', r]);
    const y = await commit('Y');
    await run(repo, ['checkout', '-q', '-b', 'cc', p]);
    await commit('C');
    const tree = await run(repo, ['rev-parse', `${r}^{tree}`]);
    const a = await dated(['commit-tree', '-p', x, '-p', y, '-m', 'A', tree]);
    const b = await dated(['commit-tree', '-p', y, '-p', x, '-m', 'B', tree]);
    await run(repo, ['branch', 'a', a]);
    await run(repo, ['branch', 'b', b]);
    expect(await mergeBaseOctopus(repo, ['a', 'b', 'cc'])).toEqual([p]);
    // Replace Q with an object that reads as a commit but does not parse.
    const body = Buffer.from('nottree xxx\n');
    const object = join(repo.workdir, '.git', 'objects', q.slice(0, 2), q.slice(2));
    await chmod(object, 0o644);
    await writeFile(
      object,
      deflateSync(Buffer.concat([Buffer.from(`commit ${body.length}\0`), body])),
    );
    await expect(mergeBaseOctopus(repo, ['a', 'b', 'cc'])).rejects.toBeInstanceOf(GitError);
  });

  it('a parent that is not a commit throws from mergeBaseIndependent', async () => {
    const repo = await repository();
    const c = await commitOn(repo, 'main', 'c');
    const tree = await run(repo, ['rev-parse', 'HEAD^{tree}']);
    const blob = (await raw(repo, ['hash-object', '-w', '--stdin'], { stdin: 'hi\n' })).stdout;
    const commit = [
      `tree ${tree}`,
      `parent ${blob.trim()}`,
      'author a <a@a> 1 +0000',
      'committer a <a@a> 1 +0000',
      '',
      'm',
      '',
    ].join('\n');
    const made = await raw(repo, ['hash-object', '-t', 'commit', '-w', '--stdin'], {
      stdin: commit,
    });
    expect(made.exitCode).toBe(0);
    await expect(mergeBaseIndependent(repo, [made.stdout.trim(), c])).rejects.toBeInstanceOf(
      GitError,
    );
  });

  it('mergeBaseIndependent drops commits reachable from the others', async () => {
    const repo = await repository();
    const root = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['branch', 'b']);
    const a = await commitOn(repo, 'main', 'a');
    const b = await commitOn(repo, 'b', 'b');
    const independent = await mergeBaseIndependent(repo, [root, 'main', 'b']);
    expect([...independent].sort()).toEqual([a, b].sort());
  });

  it('mergeBaseForkPoint uses the reflog to find where a branch forked', async () => {
    const repo = await repository();
    const fork = await commitOn(repo, 'main', 'fork');
    await run(repo, ['branch', 'topic']);
    await commitOn(repo, 'topic', 'topic work');
    // Rewrite main after topic forked: the old tip survives only in main's reflog.
    await run(repo, ['checkout', '-q', 'main']);
    await run(repo, ['commit', '-q', '--amend', '--allow-empty', '-m', 'fork rewritten']);

    expect(await mergeBase(repo, ['main', 'topic'])).not.toEqual([fork]);
    expect(await mergeBaseForkPoint(repo, 'main', 'topic')).toBe(fork);
    await run(repo, ['checkout', '-q', 'topic']);
    expect(await mergeBaseForkPoint(repo, 'main')).toBe(fork);
  });

  it('mergeBaseForkPoint skips reflog entries whose commit is gone, as Git does', async () => {
    const repo = await repository();
    const fork = await commitOn(repo, 'main', 'fork');
    await run(repo, ['branch', 'topic']);
    await commitOn(repo, 'topic', 'topic work');
    const gone = await commitOn(repo, 'main', 'later');
    await run(repo, ['commit', '-q', '--amend', '--allow-empty', '-m', 'later rewritten']);
    await unlink(join(repo.workdir, '.git', 'objects', gone.slice(0, 2), gone.slice(2)));
    expect(await mergeBaseForkPoint(repo, 'main', 'topic')).toBe(fork);
  });

  it('mergeBaseForkPoint skips reflog entries that are not commits, as Git does', async () => {
    const repo = await repository();
    await run(repo, ['config', 'core.logAllRefUpdates', 'always']);
    const fork = await commitOn(repo, 'main', 'fork');
    await run(repo, ['tag', 'lw', 'main']);
    await run(repo, ['branch', 'topic']);
    await commitOn(repo, 'topic', 'topic work');
    await commitOn(repo, 'main', 'later');
    await run(repo, ['tag', '-f', '-a', '-m', 'ann', 'lw', 'main']);
    expect(await mergeBaseForkPoint(repo, 'lw', 'topic')).toBe(fork);
  });

  it('mergeBaseForkPointEx throws when Git cannot read commit or a commit in the walk', async () => {
    const repo = await repository();
    await commitOn(repo, 'main', 'b');
    await run(repo, ['branch', 'topic']);
    await commitOn(repo, 'main', 'c');
    const t1 = await commitOn(repo, 'topic', 't1');
    const t2 = await commitOn(repo, 'topic', 't2');
    await run(repo, ['checkout', '-q', 'main']);
    const objects = join(repo.workdir, '.git', 'objects');
    await unlink(join(objects, t1.slice(0, 2), t1.slice(2)));
    await expect(mergeBaseForkPointEx(repo, 'main', 'topic')).rejects.toBeInstanceOf(GitError);
    await unlink(join(objects, t2.slice(0, 2), t2.slice(2)));
    await expect(mergeBaseForkPointEx(repo, 'main', 'topic')).rejects.toBeInstanceOf(GitError);
    // The plain function returns Git's answer, which reads like "no fork point".
    expect(await mergeBaseForkPoint(repo, 'main', 'topic')).toBeUndefined();
  });

  it('mergeBaseForkPointEx answers as the plain function where Git finds a fork point or none', async () => {
    const repo = await repository();
    const root = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['branch', 'topic']);
    await commitOn(repo, 'topic', 't');
    expect(await mergeBaseForkPointEx(repo, 'main', 'topic')).toBe(root);
    await run(repo, ['checkout', '-q', '--orphan', 'other']);
    await run(repo, ['commit', '--allow-empty', '-m', 'other root']);
    expect(await mergeBaseForkPointEx(repo, 'main', 'other')).toBeUndefined();
    await run(repo, ['branch', '1234567890123456789012345678901234567890', 'main']);
    expect(
      await mergeBaseForkPointEx(repo, '1234567890123456789012345678901234567890', 'other'),
    ).toBeUndefined();
    await expect(mergeBaseForkPointEx(repo, 'missing', 'other')).rejects.toBeInstanceOf(GitError);
    await expect(mergeBaseForkPointEx(repo, '-x')).rejects.toThrow('mergeBaseForkPointEx: ref');
  });

  it('mergeBaseForkPoint returns undefined without a fork point and throws for a missing ref', async () => {
    const repo = await repository();
    await run(repo, ['checkout', '-q', '--orphan', 'other']);
    await run(repo, ['commit', '--allow-empty', '-m', 'other root']);
    expect(await mergeBaseForkPoint(repo, 'main', 'other')).toBeUndefined();
    // A branch named like an object id is a ref name to --fork-point.
    for (const hexName of [
      '1234567890123456789012345678901234567890',
      'ABCDEF0123456789ABCDEF0123456789ABCDEF01',
    ]) {
      await run(repo, ['branch', hexName, 'main']);
      expect(await mergeBaseForkPoint(repo, hexName, 'other')).toBeUndefined();
    }
    await expect(mergeBaseForkPoint(repo, 'missing', 'other')).rejects.toBeInstanceOf(GitError);
  });

  it('refuses too few commits and option-like or empty revisions before running Git', async () => {
    const repo = await repository();
    await expect(mergeBase(repo, ['main'] as never)).rejects.toBeInstanceOf(GitArgumentError);
    await expect(mergeBaseOctopus(repo, [] as never)).rejects.toBeInstanceOf(GitArgumentError);
    await expect(mergeBaseIndependent(repo, [] as never)).rejects.toBeInstanceOf(GitArgumentError);
    await expect(mergeBase(repo, ['main', '--all'])).rejects.toBeInstanceOf(GitArgumentError);
    await expect(mergeBase(repo, ['main', ''])).rejects.toBeInstanceOf(GitArgumentError);
    await expect(mergeBaseForkPoint(repo, '-x')).rejects.toBeInstanceOf(GitArgumentError);
  });

  it('throws GitError for a revision that does not resolve', async () => {
    const repo = await repository();
    await expect(mergeBase(repo, ['main', 'missing'])).rejects.toBeInstanceOf(GitError);
    await expect(mergeBaseIndependent(repo, ['missing'])).rejects.toBeInstanceOf(GitError);
  });

  it('octopus and all combine, and unrelated histories stay empty with all', async () => {
    const repo = await repository();
    const root = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['branch', 'b']);
    await commitOn(repo, 'main', 'a');
    await commitOn(repo, 'b', 'b');
    expect(await mergeBaseOctopus(repo, ['main', 'b'], { all: true })).toEqual([root]);
    await run(repo, ['checkout', '-q', '--orphan', 'other']);
    await run(repo, ['commit', '--allow-empty', '-m', 'other root']);
    expect(await mergeBase(repo, ['main', 'other'], { all: true })).toEqual([]);
    expect(await mergeBaseOctopus(repo, ['main', 'other'], { all: true })).toEqual([]);
  });

  it('handles duplicate commits', async () => {
    const repo = await repository();
    const root = await run(repo, ['rev-parse', 'HEAD']);
    await run(repo, ['branch', 'b']);
    const a = await commitOn(repo, 'main', 'a');
    const b = await commitOn(repo, 'b', 'b');
    expect(await mergeBase(repo, ['main', 'main'])).toEqual([a]);
    expect(await mergeBase(repo, ['main', 'b', 'b'])).toEqual([root]);
    expect(await mergeBaseIndependent(repo, ['b', 'main', 'b'])).toEqual([b, a]);
  });

  it('mergeBaseForkPoint throws for a non-commit commit and an ambiguous ref', async () => {
    const repo = await repository();
    const tree = await run(repo, ['rev-parse', 'HEAD^{tree}']);
    await expect(mergeBaseForkPoint(repo, 'main', tree)).rejects.toBeInstanceOf(GitError);
    await run(repo, ['tag', 'main']);
    await expect(mergeBaseForkPoint(repo, 'main')).rejects.toBeInstanceOf(GitError);
  });

  it('a commit Git cannot read throws instead of reading as unrelated history', async () => {
    const repo = await repository();
    await commitOn(repo, 'main', 'middle');
    await run(repo, ['branch', 'b']);
    await commitOn(repo, 'main', 'a');
    await commitOn(repo, 'b', 'b');
    const middle = await run(repo, ['rev-parse', 'main~1']);
    await unlink(join(repo.workdir, '.git', 'objects', middle.slice(0, 2), middle.slice(2)));
    await expect(mergeBase(repo, ['main', 'b'])).rejects.toBeInstanceOf(GitError);
    await expect(mergeBase(repo, ['main', 'b'], { all: true })).rejects.toBeInstanceOf(GitError);
    await expect(mergeBaseOctopus(repo, ['main', 'b'])).rejects.toBeInstanceOf(GitError);
    // Git before 2.56 exits 0 here after reporting the unreadable commit.
    await expect(mergeBaseIndependent(repo, ['main', 'b'])).rejects.toBeInstanceOf(GitError);
  });

  it('throws for an already aborted signal', async () => {
    const repo = await repository();
    const controller = new AbortController();
    controller.abort();
    await expect(
      mergeBase(repo, ['main', 'main'], { signal: controller.signal }),
    ).rejects.toBeInstanceOf(GitError);
  });
});
