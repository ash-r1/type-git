/**
 * `pathspecFileNul` reads `pathspecFromFile` as NUL-separated, literal pathspecs. File names with
 * a newline or a leading double quote can only be named that way, so each command is checked
 * against real Git with such a name.
 */

import { execFileSync } from 'node:child_process';
import { mkdtemp, rm as removeDirectory, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { add } from './add.js';
import { branchCreate, branchList, branchRename } from './branch.js';
import { checkout } from './checkout.js';
import { commit } from './commit.js';
import { reset } from './reset.js';
import { restore } from './restore.js';
import { rm } from './rm.js';
import { stashList, stashPush } from './stash.js';
import { status } from './status.js';

// Not representable as a newline-separated pathspec without C-style quoting.
const ODD = 'line\nbreak "q".txt';
const PLAIN = 'plain.txt';
const IS_WINDOWS = process.platform === 'win32';
// `git checkout`, `rm` and `stash push` learned --pathspec-from-file after Git 2.25 (add, commit,
// reset and restore earlier); the legacy CI job runs Git 2.25.
const [MAJOR = 0, MINOR = 0] = (
  execFileSync('git', ['--version'], { encoding: 'utf8' }).match(/(\d+)\.(\d+)/) ?? []
)
  .slice(1)
  .map(Number);
const BEFORE_2_26 = MAJOR < 2 || (MAJOR === 2 && MINOR < 26);

describe.skipIf(IS_WINDOWS)('pathspecFileNul', () => {
  let tempDir: string;
  let repo: WorktreeRepo;
  let list: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-pathspec-nul-'));
    const env = { GIT_CONFIG_GLOBAL: join(tempDir, 'global'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(env.GIT_CONFIG_GLOBAL, '');
    repo = await initRepo(createContext({ env }), join(tempDir, 'repo'), { initialBranch: 'main' });
    await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
    await tg.raw(repo, ['config', 'user.name', 'Test User']);
    await writeFile(join(repo.workdir, ODD), 'one\n');
    await writeFile(join(repo.workdir, PLAIN), 'one\n');
    list = join(tempDir, 'paths');
    await writeFile(list, `${ODD}\0`);
  });

  afterEach(async () => {
    await removeDirectory(tempDir, { recursive: true, force: true });
  });

  async function staged(): Promise<string[]> {
    return (await status(repo)).entries
      .filter((entry) => entry.index !== '?' && entry.index !== '.')
      .map((entry) => entry.path)
      .sort();
  }

  async function commitBoth(): Promise<void> {
    await add(repo, [ODD, PLAIN]);
    await commit(repo, { message: 'both' });
    await writeFile(join(repo.workdir, ODD), 'two\n');
    await writeFile(join(repo.workdir, PLAIN), 'two\n');
  }

  it('add stages only the NUL-listed path', async () => {
    // Control: without the flag Git splits the same file at the newline and stages nothing.
    await expect(add(repo, [], { pathspecFromFile: list })).rejects.toBeInstanceOf(GitError);
    expect(await staged()).toEqual([]);

    await add(repo, [], { pathspecFromFile: list, pathspecFileNul: true });
    expect(await staged()).toEqual([ODD]);
  });

  it('commit, reset and restore take the NUL-listed path', async () => {
    await commitBoth();

    await add(repo, [ODD, PLAIN]);
    await reset(repo, undefined, { pathspecFromFile: list, pathspecFileNul: true });
    expect(await staged()).toEqual([PLAIN]);

    await add(repo, ODD);
    await commit(repo, {
      message: 'odd only',
      only: true,
      pathspecFromFile: list,
      pathspecFileNul: true,
    });
    // Only the listed path was committed; the staged change to PLAIN is still pending.
    expect(await staged()).toEqual([PLAIN]);

    await writeFile(join(repo.workdir, ODD), 'three\n');
    await add(repo, ODD);
    await restore(repo, [], { staged: true, pathspecFromFile: list, pathspecFileNul: true });
    expect(await staged()).toEqual([PLAIN]);
    await restore(repo, [], { pathspecFromFile: list, pathspecFileNul: true });
    expect((await status(repo)).entries.map((entry) => entry.path)).toEqual([PLAIN]);
  });

  it.skipIf(BEFORE_2_26)('rm, checkout and stash push take the NUL-listed path', async () => {
    await commitBoth();
    await checkout(repo, [], { pathspecFromFile: list, pathspecFileNul: true });
    expect((await status(repo)).entries.map((entry) => entry.path)).toEqual([PLAIN]);

    await writeFile(join(repo.workdir, ODD), 'three\n');
    await stashPush(repo, { pathspecFromFile: list, pathspecFileNul: true });
    expect(await stashList(repo)).toHaveLength(1);
    expect((await status(repo)).entries.map((entry) => entry.path)).toEqual([PLAIN]);

    await rm(repo, [], { cached: true, pathspecFromFile: list, pathspecFileNul: true });
    expect(await staged()).toEqual([ODD]);
  });
});

describe('pathspecFileNul refusal', () => {
  let tempDir: string;
  let repo: WorktreeRepo;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-pathspec-nul-refusal-'));
    repo = await initRepo(createContext({}), join(tempDir, 'repo'), { initialBranch: 'main' });
  });

  afterEach(async () => {
    await removeDirectory(tempDir, { recursive: true, force: true });
  });

  it('is refused without a nonempty pathspecFromFile', async () => {
    const calls: Array<() => Promise<unknown>> = [
      // @ts-expect-error -- the types refuse pathspecFileNul without pathspecFromFile too
      () => add(repo, [PLAIN], { pathspecFileNul: true }),
      () => add(repo, [], { pathspecFromFile: '', pathspecFileNul: true }),
      () => rm(repo, [], { pathspecFromFile: '', pathspecFileNul: true }),
      () => checkout(repo, [], { pathspecFromFile: '', pathspecFileNul: true }),
      () => stashPush(repo, { pathspecFromFile: '', pathspecFileNul: true }),
      // @ts-expect-error -- the types refuse pathspecFileNul without pathspecFromFile too
      () => commit(repo, { message: 'x', pathspecFileNul: true }),
      // @ts-expect-error -- the types refuse pathspecFileNul without pathspecFromFile too
      () => reset(repo, undefined, { pathspecFileNul: true }),
      // @ts-expect-error -- the types refuse pathspecFileNul without pathspecFromFile too
      () => restore(repo, [PLAIN], { pathspecFileNul: true }),
      // @ts-expect-error -- the types refuse pathspecFileNul without pathspecFromFile too
      () => rm(repo, [PLAIN], { pathspecFileNul: true }),
      // @ts-expect-error -- the types refuse pathspecFileNul without pathspecFromFile too
      () => stashPush(repo, { pathspecFileNul: true }),
      // @ts-expect-error -- the types refuse pathspecFileNul without pathspecFromFile too
      () => checkout(repo, [PLAIN], { pathspecFileNul: true }),
    ];
    for (const call of calls) {
      await expect(call()).rejects.toThrow(/pathspecFileNul-pathspecFromFile/);
      await expect(call()).rejects.toBeInstanceOf(GitArgumentError);
    }
  });
});

describe('branchRename force', () => {
  let tempDir: string;
  let repo: WorktreeRepo;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-branch-rename-'));
    const env = { GIT_CONFIG_GLOBAL: join(tempDir, 'global'), GIT_CONFIG_NOSYSTEM: '1' };
    await writeFile(env.GIT_CONFIG_GLOBAL, '');
    repo = await initRepo(createContext({ env }), join(tempDir, 'repo'), { initialBranch: 'main' });
    await tg.raw(repo, ['config', 'user.email', 'test@example.com']);
    await tg.raw(repo, ['config', 'user.name', 'Test User']);
    await writeFile(join(repo.workdir, PLAIN), 'one\n');
    await add(repo, PLAIN);
    await commit(repo, { message: 'seed' });
    await branchCreate(repo, 'topic');
    await branchCreate(repo, 'taken');
  });

  afterEach(async () => {
    await removeDirectory(tempDir, { recursive: true, force: true });
  });

  it('renames the current branch onto an existing one with force', async () => {
    await branchRename(repo, 'main', 'taken', { force: true });
    expect((await branchList(repo)).map((branch) => branch.name).sort()).toEqual([
      'taken',
      'topic',
    ]);
    expect((await tg.raw(repo, ['symbolic-ref', '--short', 'HEAD'])).stdout.trim()).toBe('taken');
  });

  it('still refuses to replace a checked-out branch with force', async () => {
    await expect(branchRename(repo, 'topic', 'main', { force: true })).rejects.toBeInstanceOf(
      GitError,
    );
    expect((await branchList(repo)).map((branch) => branch.name).sort()).toEqual([
      'main',
      'taken',
      'topic',
    ]);
  });

  it('refuses an existing name without force and replaces it with force', async () => {
    await expect(branchRename(repo, 'topic', 'taken')).rejects.toThrow(/already exists/);
    await branchRename(repo, 'topic', 'taken', { force: true });
    const names = (await branchList(repo)).map((branch) => branch.name).sort();
    expect(names).toEqual(['main', 'taken']);
  });
});
