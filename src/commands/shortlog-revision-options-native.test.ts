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
 * shortlog reads its options with parse_revision_opt: only the pseudo revision arguments reach
 * setup_revisions, so the options that only setup_revisions knows are unknown to shortlog.
 */
const CASES: readonly { readonly words: readonly string[]; readonly args: readonly unknown[] }[] = [
  { words: ['--single-worktree'], args: [['--single-worktree']] },
  { words: ['--stdin'], args: [['--stdin']] },
  { words: ['--no-filter'], args: [['--no-filter']] },
  { words: ['--filter=blob:none'], args: [['--filter', 'blob:none']] },
  { words: ['HEAD', '--stdin'], args: [{ operand: 'HEAD' }, ['--stdin']] },
  { words: ['--all'], args: [['--all']] },
  { words: ['--not', 'HEAD'], args: [['--not'], { operand: 'HEAD' }] },
  { words: ['--branches'], args: [['--branches']] },
  { words: ['--glob=refs/heads/*'], args: [['--glob', 'refs/heads/*']] },
  { words: ['--no-walk', 'HEAD'], args: [['--no-walk'], { operand: 'HEAD' }] },
  // A help request that comes first exits before the unknown option is reached.
  { words: ['-h', '--stdin'], args: [['-h'], ['--stdin']] },
  { words: ['--stdin', '-h'], args: [['--stdin'], ['-h']] },
  // After "--" the word is a path.
  { words: ['HEAD', '--', '--stdin'], args: [{ operand: 'HEAD' }, ['--'], { operand: '--stdin' }] },
];

const UNKNOWN_OPTION = /^error: unknown option `/;

describe('shortlog revision options', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-shortlog-options-'));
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
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('refuses exactly the options that Git does not know there', () => {
    for (const { words, args } of CASES) {
      const label = JSON.stringify(words);
      const result = spawnSync('git', ['-C', repo.workdir, 'shortlog', ...words], {
        env,
        input: '',
        encoding: 'utf8',
        timeout: 10000,
      });
      const unknown = UNKNOWN_OPTION.test(result.stderr);
      if (unknown) {
        expect(result.status, label).toBe(129);
        expect(() => commandArguments('shortlog', args as never), label).toThrow(GitArgumentError);
      } else {
        expect(result.status === 0 || result.stdout.startsWith('usage:'), label).toBe(true);
        expect(() => commandArguments('shortlog', args as never), label).not.toThrow();
      }
    }
  });
});
