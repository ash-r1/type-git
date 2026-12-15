import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TypeGit } from '../adapters/node/index.js';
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
  'shortlog',
  'fast-export',
] as const;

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
  [['--no-walk', '--graph', '-1', '--no-walk', 'HEAD'], false],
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
  [['--no-walk', '--graph', 'HEAD', '--not'], true],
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
    repo = await new TypeGit({ home: root, inheritEnv: false, env }).init(join(root, 'repo'));
    await writeFile(join(repo.workdir, 'f'), 'one\n');
    await repo.add('f');
    await repo.commit({ message: 'one' });
    await writeFile(join(repo.workdir, 'f'), 'two\n');
    await repo.add('f');
    await repo.commit({ message: 'two' });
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
        expect(result.status, label).not.toBe(0);
        expect(result.stderr, label).toContain(
          "options '--no-walk' and '--graph' cannot be used together",
        );
      }
      if (result.status === 0) {
        expect(build, label).not.toThrow();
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
