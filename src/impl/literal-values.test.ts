/**
 * Literal option values and operands of the convenience API that Git refuses in every repository.
 *
 * Each refused call is a type error (`@ts-expect-error`, checked by `pnpm typecheck:tests`), the
 * API refuses it with `GitArgumentError` before Git runs, and native Git refuses the same argv.
 * `acceptedLiterals` (type-checked, never run) lists calls the types must keep accepting.
 */

import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { initRepo } from '../../test/support/init-repo.js';
import { createContext } from '../adapters/node/index.js';
import type { CommitOpts, SwitchOpts, WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, type NonEmptyString } from '../core/types.js';

describe('literal values Git refuses in every repository', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;

  const native = (args: readonly string[]) =>
    spawnSync('git', ['-C', repo.workdir, ...args], { env, input: '', encoding: 'utf8' });

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-literal-values-'));
    env = {
      PATH: process.env.PATH ?? '',
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      LC_ALL: 'C',
      GIT_EDITOR: 'false',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    const git = createContext({ home: root, inheritEnv: false, env });
    repo = await initRepo(git, join(root, 'repo'), { initialBranch: 'main' });
    await writeFile(join(repo.workdir, 'tracked'), 'one\n');
    await tg.add(repo, 'tracked');
    await tg.commit(repo, { message: 'one' });
    // A stash entry, so that `stash branch` reaches the branch name check.
    await writeFile(join(repo.workdir, 'tracked'), 'two\n');
    await tg.stashPush(repo);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const cases: [string, () => Promise<unknown>, readonly string[]][] = [
    [
      'commit date without a digit or date word',
      // @ts-expect-error -- Git cannot read the date.
      () => tg.commit(repo, { message: 'x', allowEmpty: true, date: 'main' }),
      ['commit', '-m', 'x', '--allow-empty', '--date', 'main'],
    ],
    [
      'commit author with no name',
      // @ts-expect-error -- The author needs a nonempty name.
      () => tg.commit(repo, { message: 'x', allowEmpty: true, author: '<a@example.com>' }),
      ['commit', '-m', 'x', '--allow-empty', '--author', '<a@example.com>'],
    ],
    [
      'commit author with > but not Name <email>',
      // @ts-expect-error -- A malformed author.
      () => tg.commit(repo, { message: 'x', allowEmpty: true, author: 'x> <y' }),
      ['commit', '-m', 'x', '--allow-empty', '--author', 'x> <y'],
    ],
    [
      'commit fixup with an unknown suboption',
      // @ts-expect-error -- Only amend: and reword: are fixup suboptions.
      () => tg.commit(repo, { fixup: 'squash:HEAD', allowEmpty: true }),
      ['commit', '--allow-empty', '--fixup', 'squash:HEAD'],
    ],
    [
      'commitEx author with no name',
      // @ts-expect-error -- commitEx checks literals as commit does.
      () => tg.commitEx(repo, { message: 'x', allowEmpty: true, author: '<a@example.com>' }),
      ['commit', '-m', 'x', '--allow-empty', '--author', '<a@example.com>'],
    ],
    [
      'branchCreate with ..',
      // @ts-expect-error -- Not a branch name.
      () => tg.branchCreate(repo, 'a..b'),
      ['branch', 'a..b'],
    ],
    [
      'branchCreate HEAD',
      // @ts-expect-error -- HEAD is not a branch name.
      () => tg.branchCreate(repo, 'HEAD'),
      ['branch', 'HEAD'],
    ],
    [
      'branchRename to a name with a space',
      // @ts-expect-error -- Not a branch name.
      () => tg.branchRename(repo, 'main', 'my branch'),
      ['branch', '-m', 'main', 'my branch'],
    ],
    [
      'branchList sort by an unknown field',
      // @ts-expect-error -- Git knows no field "date".
      () => tg.branchList(repo, { sort: 'date' }),
      ['branch', '--sort=date'],
    ],
    [
      'stashBranch with a .lock suffix',
      // @ts-expect-error -- Not a branch name.
      () => tg.stashBranch(repo, 'topic.lock'),
      ['stash', 'branch', 'topic.lock'],
    ],
    [
      'switch to an empty target',
      // @ts-expect-error -- An empty target.
      () => tg.switch(repo, ''),
      ['switch', ''],
    ],
    [
      'switch create with a trailing slash',
      // @ts-expect-error -- Not a branch name.
      () => tg.switch(repo, 'topic/', { create: true }),
      ['switch', '-c', 'topic/'],
    ],
    [
      'switch orphan with ..',
      // @ts-expect-error -- Not a branch name.
      () => tg.switch(repo, 'a..b', { orphan: true }),
      ['switch', '--orphan', 'a..b'],
    ],
    [
      'switch forceCreate HEAD',
      // @ts-expect-error -- HEAD is not a branch name.
      () => tg.switch(repo, 'HEAD', { forceCreate: true }),
      ['switch', '-C', 'HEAD'],
    ],
    [
      'switch track alone to a target without a slash',
      // @ts-expect-error -- No branch name after a '/'.
      () => tg.switch(repo, 'main', { track: true }),
      ['switch', '--track', 'main'],
    ],
    [
      'switch track alone to a remote with nothing after the slash',
      // @ts-expect-error -- No branch name after the '/'.
      () => tg.switch(repo, 'refs/remotes/origin/', { track: true, create: false }),
      ['switch', '--track', 'refs/remotes/origin/'],
    ],
    [
      'branchCreate with a leading dash',
      // @ts-expect-error -- A leading '-' is not a branch name.
      () => tg.branchCreate(repo, '-x'),
      ['branch', '--', '-x'],
    ],
    [
      'commit with an empty date',
      // @ts-expect-error -- Git cannot read an empty date.
      () => tg.commit(repo, { message: 'x', allowEmpty: true, date: '' }),
      ['commit', '-m', 'x', '--allow-empty', '--date', ''],
    ],
  ];

  it.each(cases)('%s', async (_name, call, argv) => {
    const before = native(['for-each-ref', '--format=%(refname) %(objectname)']).stdout;
    await expect(call()).rejects.toBeInstanceOf(GitArgumentError);
    expect(native(argv).status).not.toBe(0);
    expect(native(['for-each-ref', '--format=%(refname) %(objectname)']).stdout).toBe(before);
  });

  it('keeps accepting valid literals and dynamic values (checked by typecheck:tests)', () => {
    expect(acceptedLiterals).toBeTypeOf('function');
  });
});

/** Calls the types keep accepting: valid literals, dynamic values and generic callers. */
async function acceptedLiterals(
  repo: WorktreeRepo,
  name: string,
  flag: boolean,
  brand: NonEmptyString,
  commitOpts: CommitOpts,
  switchOpts: SwitchOpts,
): Promise<void> {
  await tg.commit(repo, { message: 'x', author: 'A U Thor <a@example.com>' });
  // Without '>', Git looks the author up among existing commits.
  await tg.commit(repo, { message: 'x', author: 'someone' });
  await tg.commit(repo, { message: 'x', author: '' });
  await tg.commit(repo, { message: 'x', date: '2026-01-01T00:00:00Z' });
  await tg.commit(repo, { message: 'x', date: 'yesterday' });
  await tg.commit(repo, { message: 'x', date: '@1700000000 +0000' });
  await tg.commit(repo, { message: 'x', date: new Date() });
  await tg.commit(repo, { fixup: 'amend:HEAD' });
  await tg.commit(repo, { fixup: 'HEAD~1' });
  await tg.commit(repo, { message: name, author: name, date: name, fixup: undefined });
  await tg.commit(repo, { fixup: name });
  await tg.commit(repo, commitOpts);
  await tg.commit(repo);
  await tg.commitEx(repo, { message: 'x', date: 'now' });
  await tg.branchCreate(repo, 'feature/x', { startPoint: 'HEAD' });
  await tg.branchCreate(repo, name);
  await tg.branchCreate(repo, brand);
  await tg.branchCreate(repo, `feature/${name}`);
  await tg.branchRename(repo, 'a', 'b', { force: true });
  await tg.branchList(repo);
  await tg.branchList(repo, { sort: '-committerdate' });
  await tg.branchList(repo, { sort: 'version:refname', merged: 'main' });
  await tg.branchList(repo, { sort: name });
  await tg.stashBranch(repo, 'topic', { index: 1 });
  await tg.switch(repo, 'main');
  await tg.switch(repo, '@{-1}');
  await tg.switch(repo, 'HEAD~1', { detach: true });
  await tg.switch(repo, 'topic', { create: true, track: true, startPoint: 'origin/main' });
  await tg.switch(repo, 'origin/main', { track: true });
  // A dynamic create flag may be false, so the target may name an existing branch.
  await tg.switch(repo, 'HEAD', { create: flag });
  await tg.switch(repo, 'main', { create: flag, track: true });
  await tg.switch(repo, name, { create: true });
  await tg.switch(repo, brand, { track: true });
  await tg.switch(repo, name, switchOpts);
  await tg.switch(repo, '@{-1}', { forceCreate: true });
  await tg.branchCreate(repo, '@');
  // Checked only when the flag is the literal true, as an `as const` object gives.
  await tg.switch(repo, 'topic', { create: true, quiet: true } as const);
  // With track alone the new branch is named after the first '/': origin/topic makes topic.
  await tg.switch(repo, 'refs/remotes/origin/topic', { track: true });
  await tg.switch(repo, 'origin/feature/x', { track: true, quiet: true });
  await tg.switch(repo, name, { track: true });
  await tg.switch(repo, 'main', { track: flag });
  // A union with a non-finite member is left to the runtime check; a finite union is checked.
  const mixed = name as 'HEAD' | `feature/${string}`;
  await tg.branchCreate(repo, mixed);
  await tg.switch(repo, mixed, { create: true });
  await tg.commit(repo, { author: name as '>' | `${string} <${string}>` });
  await tg.branchList(repo, { sort: name as 'date' | `-${string}` });
  // @ts-expect-error -- Every member is a literal and HEAD is not a branch name.
  await tg.branchCreate(repo, name as 'HEAD' | 'main');
  // A caller generic over the value passes the type argument explicitly.
  const generic = async <S extends string>(value: S) => {
    await tg.branchCreate<string>(repo, value);
    await tg.branchRename<string>(repo, 'a', value);
    await tg.stashBranch<string>(repo, value);
    await tg.switch<string>(repo, value);
    await tg.switch<string>(repo, value, { create: true });
    await tg.switch<string>(repo, value, { create: flag, quiet: true });
    await tg.switch<string>(repo, value, { track: true });
    await tg.switch<string>(repo, value, { create: false, orphan: false, track: true });
    await tg.commit<string, string, string>(repo, { author: value, date: value, fixup: value });
    await tg.branchList<string>(repo, { sort: value });
  };
  await generic('topic');
}
