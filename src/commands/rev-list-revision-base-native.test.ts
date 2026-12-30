import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const S = ['--'];
const IM = ['--ignore-missing'];
const W = (...words: string[]) => words.map((operand) => ({ operand }));

// rev-list reads its revisions with setup_revisions, as log does, so it refuses the words log
// refuses: with a "--" every earlier word is a revision, and ":", a name that starts with "~",
// a lone "^", a range with such a side or a bad "^-" parent number never resolves. Words whose
// outcome depends on the repository (a missing "^HEAD~9", a "a:b..c" that may name a blob, or
// "~1" without "--", which Git then tries as a path) are left to Git.
const CASES: {
  tokens: unknown[];
  valid: boolean;
  git?: boolean;
  since?: readonly [number, number];
}[] = [
  { tokens: [...W('HEAD'), S], valid: true },
  { tokens: [...W('HEAD~0'), S], valid: true },
  // Git before 2.30 exits 129 when "HEAD^@" of a root commit leaves no revision.
  { tokens: [...W('HEAD^@'), S], valid: true, since: [2, 30] },
  { tokens: [...W('HEAD'), S, ...W('~1')], valid: true },
  // Git before 2.30 exits 129 when --ignore-missing leaves no revision.
  { tokens: [IM, ...W('~1'), S], valid: true, since: [2, 30] },
  { tokens: [...W('~1'), S], valid: false },
  { tokens: [...W(':'), S], valid: false },
  { tokens: [...W('^'), S], valid: false },
  { tokens: [...W('HEAD', '^'), S], valid: false },
  { tokens: [...W('HEAD', '~1'), S], valid: false },
  { tokens: [['--all'], ...W('~1'), S], valid: false },
  { tokens: [...W('HEAD..~1'), S], valid: false },
  { tokens: [...W('HEAD...:'), S], valid: false },
  { tokens: [...W('.'), S], valid: false },
  { tokens: [...W('HEAD^-0'), S], valid: false },
  { tokens: [IM, ...W('HEAD^-0'), S], valid: false },
  { tokens: [...W('^'), IM, S], valid: false },
  { tokens: [...W('~1'), ['--all']], valid: false },
  { tokens: [...W('HEAD', '~1'), ['--count']], valid: false },
  { tokens: [...W(':'), ['--all']], valid: false },
  { tokens: [...W('..'), ['--all']], valid: false },
  { tokens: [['--missing=print'], ...W('~1'), S], valid: false },
  { tokens: [['--stdin'], ...W('~1'), S], valid: false },
  { tokens: [...W('HEAD'), ['--count'], S], valid: true },
  { tokens: [['--objects'], ...W('HEAD'), S], valid: true },
  // With no revision, ref selector or --stdin, setup_revisions looks up --default and dies when
  // it never resolves, also after --ignore-missing.
  { tokens: [['--default', '~1']], valid: false },
  { tokens: [['--ignore-missing'], ['--default', ':'], S], valid: false },
  { tokens: [['--default', 'HEAD^-0'], ['--count']], valid: false },
  { tokens: [['--default', '^']], valid: false },
  { tokens: [['--default', '^HEAD']], valid: false },
  { tokens: [['--default', '^HEAD^!'], ['--count']], valid: false },
  { tokens: [['--default', 'HEAD']], valid: true },
  // Git looks --default up as one object name: no range, "^!", "^@" or "^-" suffix resolves, unless
  // a ":" or "{" before it can hold the mark.
  { tokens: [['--default', 'HEAD^!']], valid: false },
  { tokens: [['--default', 'HEAD^@']], valid: false },
  { tokens: [['--default', 'HEAD^-']], valid: false },
  { tokens: [['--default', 'HEAD^-1']], valid: false },
  { tokens: [['--default', 'HEAD..HEAD']], valid: false },
  { tokens: [['--default', 'HEAD...HEAD']], valid: false },
  { tokens: [['--default', '..']], valid: false },
  { tokens: [['--default', 'HEAD^{/o..}']], valid: true },
  { tokens: [['--default', ':/o..']], valid: true },
  { tokens: [['--default', 'HEAD^!'], ...W('HEAD')], valid: true },
  {
    tokens: [
      ['--default', '~1'],
      ['--default', 'HEAD'],
    ],
    valid: true,
  },
  {
    tokens: [
      ['--default', 'HEAD'],
      ['--default', '~1'],
    ],
    valid: false,
  },
  { tokens: [['--default', '~1'], ...W('HEAD')], valid: true },
  { tokens: [['--all'], ['--default', '~1']], valid: true },
  // --merge adds the merge heads before the default is looked up; without a merge it dies.
  { tokens: [['--merge'], ['--default', '~1']], valid: true, git: false },
  { tokens: [['--default', '^'], ['--merge']], valid: true, git: false },
  // --stdin may supply a revision, and a name may exist, so these are left to Git.
  { tokens: [['--stdin'], ['--default', '~1']], valid: true, git: false },
  { tokens: [['--default', 'nope']], valid: true, git: false },
  { tokens: [['--default', 'HEAD:a..b']], valid: true, git: false },
  { tokens: [['--default', 'HEAD:file^-0']], valid: true, git: false },
  { tokens: [['--default', ':/^-0']], valid: true, git: false },
  { tokens: [['--default', 'HEAD^{/^-0}']], valid: true, git: false },
  { tokens: [['--default', 'foo^!@{upstream}']], valid: true, git: false },
  { tokens: [...W('~1')], valid: true, git: false },
  { tokens: [...W('^HEAD~9'), S], valid: true, git: false },
];

describe('rev-list revision words before "--"', () => {
  let root: string;
  let work: string;
  let env: Record<string, string>;
  const native = (args: string[]) => {
    const result = spawnSync('git', ['-C', work, ...args], { env, input: '', encoding: 'utf8' });
    expect(result.error).toBeUndefined();
    return result;
  };

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-rev-list-base-'));
    work = join(root, 'work');
    env = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] =>
            entry[1] !== undefined && !entry[0].toUpperCase().startsWith('GIT_'),
        ),
      ),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      LC_ALL: 'C',
      GIT_AUTHOR_NAME: 'Fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    };
    expect(spawnSync('git', ['init', '-q', work], { env }).status).toBe(0);
    expect(native(['commit', '-q', '--allow-empty', '-m', 'one']).status).toBe(0);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const words = (tokens: unknown[]) => [
    'rev-list',
    ...tokens.flatMap((token) =>
      Array.isArray(token) ? (token as string[]) : [(token as { operand: string }).operand],
    ),
  ];

  it('refuses what Git refuses for every repository', () => {
    for (const { tokens, valid } of CASES) {
      let accepted = true;
      try {
        expect(commandArguments('rev-list', tokens as never, true)).toEqual(words(tokens));
      } catch (error) {
        if (!(error instanceof GitArgumentError)) {
          throw error;
        }
        accepted = false;
      }
      expect({ tokens, accepted }).toEqual({ tokens, accepted: valid });
    }
  });

  it('matches Git', () => {
    for (const { tokens, valid, git, since } of CASES) {
      if (since && !gitAtLeast(...since)) {
        continue;
      }
      const result = native(words(tokens));
      expect({ tokens, accepted: result.status === 0 }).toEqual({
        tokens,
        accepted: git ?? valid,
      });
    }
  });
});
