import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

/**
 * setup_revisions dies when --no-walk is still in effect together with --graph. Only an
 * uninteresting revision (^A, A..B, A^!, A^-, or a word after --not) clears no_walk while the
 * words are read, so positive revisions and paths keep the conflict.
 */
const COMMANDS = [
  'log',
  'rev-list',
  'diff',
  'diff-tree',
  'diff-index',
  'diff-files',
  'fast-export',
] as const;

/** Newer Git names the option pair; older releases such as 2.25 say "cannot combine". */
const CONFLICT =
  /options '--no-walk' and '--graph' cannot be used together|cannot combine --no-walk with --graph/;

type Case = readonly [words: readonly string[], accepted: boolean];

/** ROOT is replaced by the root commit. */
const CASES: readonly Case[] = [
  [['--no-walk', '--graph', 'HEAD'], false],
  [['--graph', '--no-walk', 'HEAD'], false],
  [['--no-walk=unsorted', '--graph', 'HEAD'], false],
  [['--no-walk', '--graph', 'HEAD', '--', 'f'], false],
  [['--no-walk', '--graph', 'HEAD~1', 'HEAD'], false],
  [['--no-walk', '--graph', 'HEAD^@'], false],
  [['--no-walk', '--graph', 'ROOT^@'], false],
  [['--no-walk', '--graph', '@'], false],
  [['--no-walk', '--graph', 'f'], false],
  [['--no-walk', '--graph', '--max-count=1', '--no-walk', 'HEAD'], false],
  [['--no-walk', '--graph', '--do-walk', '--no-walk', 'HEAD'], false],
  // An uninteresting revision clears no_walk; a word that may be one is left to Git.
  [['--no-walk', '--graph', '^HEAD'], true],
  [['--no-walk', '--graph', 'HEAD~1..HEAD'], true],
  [['--no-walk', '--graph', 'HEAD~1...HEAD'], true],
  [['--no-walk', '--graph', 'HEAD..'], true],
  [['--no-walk', '--graph', 'HEAD^!'], true],
  [['--no-walk', '--graph', 'HEAD^-'], true],
  [['--no-walk', '--graph', 'HEAD', '^HEAD~1'], true],
  [['--no-walk', '--graph', '--not', 'HEAD'], true],
  [['--no-walk', '--graph', '--not', 'HEAD', '--not', 'HEAD'], true],
  [['--no-walk', '--graph', '--not', '--not', '--not', 'HEAD'], true],
  // Each --not flips the words after it, so an even number leaves them interesting.
  [['--no-walk', '--graph', 'HEAD', '--not'], false],
  [['--no-walk', '--graph', '--not', '--not', 'HEAD'], false],
  // A count or --do-walk re-enables walking.
  [['--no-walk', '--graph', '-1', 'HEAD'], true],
  [['--no-walk', '--graph', '--do-walk', 'HEAD'], true],
  [['--no-walk', 'HEAD'], true],
  [['--graph', 'HEAD'], true],
];

function tokens(words: readonly string[]): unknown[] {
  return words.map((word) => {
    if (word.startsWith('--') && word.includes('=')) {
      const at = word.indexOf('=');
      return [word.slice(0, at), word.slice(at + 1)];
    }
    return word === '--' || word.startsWith('-') ? [word] : { operand: word };
  });
}

describe('--no-walk with --graph and revision words', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  let rootCommit: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-no-walk-graph-'));
    env = {
      PATH: process.env.PATH ?? '',
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_COUNT: '0',
      LC_ALL: 'C',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    repo = await tg.init(createContext({ home: root, inheritEnv: false, env }), join(root, 'repo'));
    await writeFile(join(repo.workdir, 'f'), 'one\n');
    await tg.add(repo, 'f');
    await tg.commit(repo, { message: 'one' });
    await writeFile(join(repo.workdir, 'f'), 'two\n');
    await tg.add(repo, 'f');
    await tg.commit(repo, { message: 'two' });
    rootCommit = native(['rev-list', '--max-parents=0', 'HEAD']).stdout.trim();
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const native = (words: readonly string[]) =>
    spawnSync('git', ['-C', repo.workdir, ...words], {
      env,
      input: '',
      encoding: 'utf8',
      timeout: 10000,
    });

  it.each(COMMANDS)('%s refuses only the conflicts Git refuses', (command) => {
    for (const [words, accepted] of CASES) {
      const plain = words.map((word) => word.replace('ROOT', rootCommit));
      const label = JSON.stringify([command, ...plain]);
      const result = native([command, ...plain]);
      const build = () => commandArguments(command, tokens(plain) as never);
      if (accepted) {
        // Other rules of the command may still refuse; the conflict itself must not.
        try {
          build();
        } catch (error) {
          expect(String(error), label).not.toMatch(/no-walk-graph/);
        }
      } else {
        expect(build, label).toThrow(GitArgumentError);
        expect(build, label).toThrow(/no-walk-graph/);
        expect(result.status, label).not.toBe(0);
        expect(result.stderr, label).toMatch(CONFLICT);
      }
      if (result.status === 0) {
        expect(build, label).not.toThrow();
      }
    }
  });

  it('shortlog and blame apply a count before --no-walk, so the count does not clear it', () => {
    const cases: readonly (readonly [string, readonly string[], boolean])[] = [
      ['shortlog', ['--no-walk', '--graph', '-1', 'HEAD'], false],
      ['shortlog', ['--no-walk', '--graph', '--max-count=1', 'HEAD'], false],
      ['shortlog', ['--no-walk', '--graph', '--do-walk', 'HEAD'], true],
      ['shortlog', ['--no-walk', '--graph', 'HEAD'], false],
      ['shortlog', ['--no-walk', '--graph', '^HEAD'], true],
      ['blame', ['--no-walk', '--graph', '-1', 'HEAD', '--', 'f'], false],
      ['blame', ['--no-walk', '--graph', '--max-count=1', 'HEAD', '--', 'f'], false],
      ['blame', ['--no-walk', '--graph', '^HEAD', '--', 'f'], true],
      // fast-export drops "--" in its first pass, so --not after it still flips the next word.
      ['fast-export', ['--no-walk', '--graph', 'HEAD', '--', '--not', 'HEAD~1'], true],
      // Left to Git: log keeps "--", so these are paths, but type-git counts the flip anyway.
      ['log', ['--no-walk', '--graph', 'HEAD', '--', '--not', 'HEAD~1'], true],
      ['log', ['--no-walk', '--graph', 'HEAD', '--', '--not'], false],
      // blame's own count options no longer leave --no-walk set.
      ['blame', ['-1', '--', 'f', 'HEAD'], true],
    ];
    for (const [command, words, accepted] of cases) {
      const label = JSON.stringify([command, ...words]);
      const result = native([command, ...words]);
      const build = () => commandArguments(command as never, tokens(words) as never);
      if (accepted) {
        expect(build, label).not.toThrow();
      } else {
        expect(build, label).toThrow(/no-walk-graph/);
        expect(result.stderr, label).toMatch(CONFLICT);
      }
      if (result.status === 0) {
        expect(build, label).not.toThrow();
      }
    }
  });

  it('cherry-pick and revert start with --no-walk like show', () => {
    for (const command of ['cherry-pick', 'revert'] as const) {
      for (const words of [
        ['--graph', 'HEAD'],
        ['--graph', 'HEAD~1', 'HEAD'],
      ]) {
        const label = JSON.stringify([command, ...words]);
        expect(() => commandArguments(command, tokens(words) as never), label).toThrow(
          /no-walk-graph/,
        );
        // Git dies before it touches the repository.
        const result = native([command, ...words]);
        expect(result.status, label).toBe(128);
        expect(result.stderr, label).toMatch(CONFLICT);
      }
      // A count, --do-walk or an uninteresting revision clears it; Git is not run here because it
      // would replay commits. The first pass drops "--", so --not after it still flips.
      for (const words of [
        ['--graph', '-1', 'HEAD'],
        ['--graph', '--do-walk', 'HEAD'],
        ['--graph', 'HEAD~1..HEAD'],
        ['--graph', 'HEAD', '--', '--not', 'HEAD~1'],
      ]) {
        expect(
          () => commandArguments(command, tokens(words) as never),
          JSON.stringify([command, ...words]),
        ).not.toThrow();
      }
    }
  });

  it('show starts with --no-walk, so --graph needs a count, --do-walk or an uninteresting word', () => {
    const cases: readonly Case[] = [
      [['--graph', 'HEAD'], false],
      [['--graph', 'HEAD', '--', 'f'], false],
      [['--graph', '-1', 'HEAD'], true],
      [['--graph', '--do-walk', 'HEAD'], true],
      [['--graph', 'HEAD~1..HEAD'], true],
    ];
    for (const [words, accepted] of cases) {
      const label = JSON.stringify(['show', ...words]);
      const result = native(['show', ...words]);
      const build = () => commandArguments('show', tokens(words) as never);
      if (accepted) {
        expect(build, label).not.toThrow();
      } else {
        expect(build, label).toThrow(/no-walk-graph/);
        expect(result.status, label).toBe(128);
      }
    }
  });
});
