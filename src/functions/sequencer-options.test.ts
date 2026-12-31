/**
 * Sequencer and history-rewriting options against real Git: `quit` for cherry-pick, revert and
 * rebase, cherry-pick `keepRedundantCommits`, rebase `trailer`, merge `file` and the stash apply
 * conflict labels.
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initRepo } from '../../test/support/init-repo.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { cherryPick } from './cherry-pick.js';
import { openRepo } from './git/open.js';
import { merge } from './merge.js';
import { rebase } from './rebase.js';
import { raw } from './repository.js';
import { revert } from './revert.js';
import { stashApply } from './stash.js';

const [major = 0, minor = 0] = (
  /(\d+)\.(\d+)/.exec(execFileSync('git', ['--version'], { encoding: 'utf8' })) ?? []
)
  .slice(1)
  .map(Number);
const atLeast = (wantMajor: number, wantMinor: number): boolean =>
  major > wantMajor || (major === wantMajor && minor >= wantMinor);

describe('sequencer options', () => {
  let tempDir: string;
  let git: GitContext;
  let counter = 0;

  /** Runs a fixture command and fails loudly, so a broken fixture is not read as a result. */
  async function setup(repo: WorktreeRepo, argv: string[]): Promise<void> {
    const result = await raw(repo, argv);
    if (result.exitCode !== 0) {
      throw new Error(`git ${argv.join(' ')} failed: ${result.stderr}`);
    }
  }

  /** A repository whose `main` and `topic` both change `file.txt`, so picks conflict. */
  async function conflicting(): Promise<WorktreeRepo> {
    counter += 1;
    const repo = (await initRepo(git, join(tempDir, `repo-${counter}`), {
      initialBranch: 'main',
    })) as WorktreeRepo;
    const file = join(repo.workdir, 'file.txt');
    await writeFile(file, 'base\n');
    await setup(repo, ['add', 'file.txt']);
    await setup(repo, ['commit', '-m', 'base']);
    await setup(repo, ['branch', 'topic']);
    await writeFile(file, 'main\n');
    await setup(repo, ['commit', '-am', 'main change']);
    await setup(repo, ['switch', '-q', 'topic']);
    await writeFile(file, 'topic\n');
    await setup(repo, ['commit', '-am', 'topic change']);
    await setup(repo, ['commit', '--allow-empty', '-m', 'topic empty follow-up']);
    return repo;
  }

  async function head(repo: WorktreeRepo): Promise<string> {
    return (await raw(repo, ['rev-parse', 'HEAD'])).stdout.trim();
  }

  beforeAll(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-sequencer-'));
    // HOME rather than GIT_CONFIG_GLOBAL: Git before 2.32 ignores GIT_CONFIG_GLOBAL.
    const env = {
      HOME: tempDir,
      XDG_CONFIG_HOME: join(tempDir, 'xdg'),
      GIT_CONFIG_NOSYSTEM: '1',
    };
    await writeFile(
      join(tempDir, '.gitconfig'),
      '[user]\n\tname = Test User\n\temail = test@example.com\n[maintenance]\n\tauto = false\n',
    );
    git = { runtime: createNodeAdapters(), env };
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('cherry-pick quit forgets the sequence and keeps HEAD', async () => {
    const repo = await conflicting();
    await raw(repo, ['switch', '-q', 'main']);
    const before = await head(repo);
    await expect(cherryPick(repo, ['topic~1', 'topic'])).rejects.toThrow(GitError);
    expect(existsSync(join(repo.workdir, '.git', 'sequencer'))).toBe(true);
    await cherryPick(repo, [], { quit: true });
    expect(existsSync(join(repo.workdir, '.git', 'sequencer'))).toBe(false);
    expect(await head(repo)).toBe(before);
    // Nothing in progress: Git treats --quit as a no-op.
    await cherryPick(repo, [], { quit: true });
  });

  it('refuses quit together with other modes or pick options', async () => {
    const repo = await conflicting();
    await expect(cherryPick(repo, [], { quit: true, abort: true } as never)).rejects.toThrow(
      GitArgumentError,
    );
    await expect(cherryPick(repo, [], { quit: true, noCommit: true } as never)).rejects.toThrow(
      GitArgumentError,
    );
    await expect(
      cherryPick(repo, [], { quit: true, keepRedundantCommits: true } as never),
    ).rejects.toThrow(GitArgumentError);
    await expect(revert(repo, [], { quit: true, mainline: 1 } as never)).rejects.toThrow(
      GitArgumentError,
    );
    await expect(rebase(repo, { quit: true, upstream: 'main' } as never)).rejects.toThrow(
      GitArgumentError,
    );
  });

  it('cherry-pick keepRedundantCommits keeps a commit that becomes empty', async () => {
    const repo = await conflicting();
    await raw(repo, ['switch', '-q', 'main']);
    const before = await head(repo);
    await cherryPick(repo, 'HEAD', { keepRedundantCommits: true });
    expect((await raw(repo, ['rev-parse', 'HEAD~1'])).stdout.trim()).toBe(before);
    expect((await raw(repo, ['diff', '--quiet', 'HEAD~1', 'HEAD'])).exitCode).toBe(0);
  });

  it('passes an empty strategy option to cherry-pick and revert, which accept it', async () => {
    const repo = await conflicting();
    await writeFile(join(repo.workdir, 'other.txt'), 'other\n');
    await setup(repo, ['add', 'other.txt']);
    await setup(repo, ['commit', '-m', 'other']);
    await setup(repo, ['switch', '-q', 'main']);
    const before = await head(repo);
    await cherryPick(repo, 'topic', { strategyOption: '' });
    expect((await raw(repo, ['rev-parse', 'HEAD~1'])).stdout.trim()).toBe(before);
    await revert(repo, 'HEAD', { strategyOption: '' });
    expect((await raw(repo, ['rev-parse', 'HEAD~2'])).stdout.trim()).toBe(before);
    // Sent, so Git's refusal next to a control operation applies, in the types and at runtime.
    await expect(
      // @ts-expect-error -- an empty strategy option is sent, so it conflicts with abort
      cherryPick(repo, [], { abort: true, strategyOption: '' }),
    ).rejects.toThrow(GitArgumentError);
  });

  it('revert quit forgets the sequence and keeps HEAD', async () => {
    const repo = await conflicting();
    await writeFile(join(repo.workdir, 'file.txt'), 'later\n');
    await raw(repo, ['commit', '-am', 'later']);
    const before = await head(repo);
    await expect(revert(repo, ['HEAD~2', 'HEAD~1'])).rejects.toThrow(GitError);
    await revert(repo, [], { quit: true });
    expect(existsSync(join(repo.workdir, '.git', 'sequencer'))).toBe(false);
    expect(await head(repo)).toBe(before);
  });

  it('rebase quit ends the rebase where HEAD is', async () => {
    const repo = await conflicting();
    await expect(rebase(repo, { upstream: 'main' })).rejects.toThrow(GitError);
    const during = await head(repo);
    await rebase(repo, { quit: true });
    // Git before 2.26 uses the apply backend, which keeps its state in rebase-apply.
    expect(existsSync(join(repo.workdir, '.git', 'rebase-merge'))).toBe(false);
    expect(existsSync(join(repo.workdir, '.git', 'rebase-apply'))).toBe(false);
    expect(await head(repo)).toBe(during);
    // Unlike cherry-pick and revert, rebase fails when nothing is in progress.
    await expect(rebase(repo, { quit: true })).rejects.toThrow(GitError);
  });

  it.skipIf(!atLeast(2, 54))('rebase trailer adds trailers to every commit', async () => {
    const repo = await conflicting();
    await rebase(repo, {
      upstream: 'HEAD~2',
      trailer: ['Reviewed-by: A U Thor <a@example.com>', 'Acked-by: B'],
    });
    const body = (await raw(repo, ['log', '-2', '--format=%(trailers:only)%x00'])).stdout;
    expect(body.split('\0').filter((t) => t.includes('Reviewed-by: A U Thor'))).toHaveLength(2);
    expect(body).toContain('Acked-by: B');
  });

  it('refuses rebase trailer with the apply backend, empty or multi-line', async () => {
    const repo = await conflicting();
    await expect(rebase(repo, { upstream: 'HEAD~1', trailer: '' })).rejects.toThrow(/trailer/);
    await expect(rebase(repo, { upstream: 'HEAD~1', trailer: ['A: b\nC: d'] })).rejects.toThrow(
      /trailer/,
    );
    await expect(
      rebase(repo, { upstream: 'HEAD~1', apply: true, trailer: 'X: y' } as never),
    ).rejects.toThrow(/trailer|apply/);
  });

  it('merge file reads the message from a file', async () => {
    const repo = await conflicting();
    await raw(repo, ['switch', '-q', '-c', 'side', 'main~1']);
    await writeFile(join(repo.workdir, 'other.txt'), 'other\n');
    await raw(repo, ['add', 'other.txt']);
    await raw(repo, ['commit', '-m', 'other']);
    await writeFile(join(tempDir, `merge-msg-${counter}.txt`), 'Merge from a file\n\nbody\n');
    await merge(repo, 'main', { ff: 'no', file: join(tempDir, `merge-msg-${counter}.txt`) });
    expect((await raw(repo, ['log', '-1', '--format=%B'])).stdout.trim()).toBe(
      'Merge from a file\n\nbody',
    );
    await expect(merge(repo, 'main', { file: '' })).rejects.toThrow(/file/);
    await expect(merge(repo, 'main', { abort: true, file: 'x' } as never)).rejects.toThrow(
      GitArgumentError,
    );
  });

  it('merge file resolves a relative path from the directory the repository was opened at', async () => {
    const repo = await conflicting();
    await setup(repo, ['switch', '-q', '-c', 'side', 'main~1']);
    await mkdir(join(repo.workdir, 'sub'));
    await writeFile(join(repo.workdir, 'sub', 'msg.txt'), 'Merge from sub\n');
    const sub = (await openRepo(git, join(repo.workdir, 'sub'))) as WorktreeRepo;
    await merge(sub, 'main', { ff: 'no', file: 'msg.txt' });
    expect((await raw(repo, ['log', '-1', '--format=%s'])).stdout.trim()).toBe('Merge from sub');
  });

  it.skipIf(!atLeast(2, 55))('stash apply writes the given conflict labels', async () => {
    const repo = await conflicting();
    await writeFile(join(repo.workdir, 'file.txt'), 'stashed\n');
    await raw(repo, ['stash', 'push', '-q']);
    await writeFile(join(repo.workdir, 'file.txt'), 'upstream\n');
    await raw(repo, ['commit', '-qam', 'upstream']);
    await expect(
      stashApply(repo, { labelOurs: 'mine', labelTheirs: 'saved', labelBase: 'origin' }),
    ).rejects.toThrow(GitError);
    const text = await readFile(join(repo.workdir, 'file.txt'), 'utf8');
    expect(text).toContain('<<<<<<< mine');
    expect(text).toContain('>>>>>>> saved');
  });

  it('refuses stash labels with a line feed', async () => {
    const repo = await conflicting();
    await expect(stashApply(repo, { labelOurs: 'a\nb' })).rejects.toThrow(/line break/);
    await expect(stashApply(repo, { labelBase: 'a\rb' })).rejects.toThrow(/line break/);
  });
});
