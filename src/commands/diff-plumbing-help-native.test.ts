import { spawnSync } from 'node:child_process';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

/**
 * diff-tree, diff-index and diff-files run setup_revisions (with diff_setup_done) before they
 * look at the leftover words, so a -h that is not the only word is reached only after the
 * revision words, the pathspecs and the diff/revision option conflicts were checked.
 */
const COMMANDS = ['diff-tree', 'diff-index', 'diff-files'] as const;

/** Words in Git's order; `{ operand }` marks a word that must not be read as an option. */
type Word = string | { operand: string };
const CASES: readonly (readonly Word[])[] = [
  ['-h'],
  ['HEAD', '-h'],
  ['-h', 'HEAD'],
  ['-p', '-h'],
  ['', '-h'],
  ['-h', ''],
  ['^', '-h'],
  ['HEAD', '--', '', '-h'],
  ['-O', '--', 'HEAD', '-h'],
  [''],
  ['HEAD', ''],
  ['--', ''],
  ['^'],
  ['^^HEAD'],
  ['~1', '--'],
  ['--ignore-missing', '', 'HEAD'],
  ['', '--ignore-missing', 'HEAD'],
  ['--ignore-missing', '^', 'HEAD'],
  ['-O', '--', 'HEAD'],
  ['--default', '--', 'HEAD'],
  ['HEAD'],
  ['HEAD', '--', 'f'],
  ['f'],
  ['--', 'f'],
  ['--end-of-options', 'HEAD'],
  ['--end-of-options', 'HEAD', '--', 'f'],
  ['--end-of-options', '--', 'f'],
  ['--end-of-options', 'f'],
  ['--end-of-options', ''],
  ['--end-of-options', '^'],
  ['--end-of-options', '-h'],
  ['--end-of-options', '-p'],
  ['--end-of-options', '--end-of-options'],
  ['--end-of-options', 'HEAD', '--', { operand: '-p' }],
  ['-p', '--end-of-options', 'HEAD'],
  ['-h', '--end-of-options', 'HEAD'],
];

/** Option conflicts that diff_setup_done and setup_revisions report, by the Git that has them. */
const CONFLICT_CASES: readonly (readonly [number, readonly Word[]])[] = [
  [43, ['--name-only', '--name-status', '-h']],
  [43, ['-h', '--name-only', '--name-status', 'HEAD']],
  [43, ['-S', 'x', '-G', 'y', '-h']],
  [43, ['-G', 'x', '--pickaxe-regex', '-h']],
  [43, ['--graph', '--reverse', 'HEAD', '-h']],
  [43, ['--combined-all-paths', 'HEAD', '-h']],
  [43, ['--filter=blob:none', 'HEAD', '-h']],
  [55, ['--boundary', '--maximal-only', '-h']],
  [55, ['--graph-lane-limit=1', 'HEAD', '-h']],
];

/**
 * Dash words after --end-of-options are revisions, and a dash word can name a ref
 * (refs/heads/-x), so whether Git accepts them depends on the repository; type-git leaves them
 * to Git.
 */
const REF_DEPENDENT: readonly (readonly Word[])[] = [
  [{ operand: '-x' }],
  [{ operand: '-' }],
  ['HEAD', { operand: '-' }],
  [{ operand: '--end-of-options' }],
];

const VALUED = new Set(['-O', '--default', '-S', '-G']);

function tokens(words: readonly Word[]): unknown[] {
  const result: unknown[] = [];
  let pending: string | undefined;
  for (const word of words) {
    if (pending !== undefined) {
      result.push([pending, typeof word === 'string' ? word : word.operand]);
      pending = undefined;
    } else if (typeof word !== 'string') {
      result.push(word);
    } else if (VALUED.has(word)) {
      pending = word;
    } else if (word.startsWith('-')) {
      result.push([word]);
    } else {
      result.push({ operand: word });
    }
  }
  return result;
}

describe('diff-tree, diff-index and diff-files checks that precede a later -h', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-diff-plumbing-help-'));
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
    await writeFile(join(repo.workdir, 'f'), 'three\n');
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

  it.each(COMMANDS)('%s refuses what Git refuses before it reaches a later -h', (command) => {
    const minor = Number(/^git version 2\.(\d+)/.exec(native(['--version']).stdout)?.[1] ?? 0);
    const conflicts = CONFLICT_CASES.filter(([since]) => minor >= since).map(([, words]) => words);
    for (const words of [...CASES, ...conflicts]) {
      const plain = words.map((word) => (typeof word === 'string' ? word : word.operand));
      const label = JSON.stringify([command, ...plain]);
      const result = native([command, ...plain]);
      const args = tokens(words);
      const usage =
        result.status === 129 && `${result.stdout}${result.stderr}`.startsWith('usage:');
      if (result.status === 0 || (usage && plain.includes('-h'))) {
        // A -h left over after setup_revisions prints the usage; type-git treats it as help.
        expect(() => commandArguments(command, args as never), label).not.toThrow();
        continue;
      }
      if (usage) {
        // Arity of the trees, revisions and paths after setup_revisions is not part of this check.
        continue;
      }
      expect(result.status, label).not.toBe(0);
      expect(() => commandArguments(command, args as never), label).toThrow(GitArgumentError);
    }
  });

  it.each(COMMANDS)('%s leaves dash revisions after --end-of-options to Git', (command) => {
    for (const words of REF_DEPENDENT) {
      const args = [['--end-of-options'], ...tokens(words)];
      const label = JSON.stringify([command, '--end-of-options', ...words]);
      if (command === 'diff-files' && words.length > 1) {
        // A word before the "-" is a revision, which diff-files refuses, or a path, after which
        // setup_revisions dies on the "-"; either way Git fails.
        expect(() => commandArguments(command, args as never), label).toThrow(
          /\[diff-files\.option-after-operand\]/,
        );
        const plain = words.map((word) => (typeof word === 'string' ? word : word.operand));
        expect(native([command, '--end-of-options', ...plain]).status, label).not.toBe(0);
        continue;
      }
      expect(() => commandArguments(command, args as never), label).not.toThrow();
    }
    // A raw "--" operand would become the separator, so it is refused; use ["--"] instead.
    expect(() =>
      commandArguments(command, [['--end-of-options'], { operand: '--' }] as never),
    ).toThrow(GitArgumentError);
  });

  it('diff-tree resolves a dash ref after --end-of-options', () => {
    expect(native(['update-ref', 'refs/heads/-x', 'HEAD']).status).toBe(0);
    try {
      const result = native(['diff-tree', '--end-of-options', '-x']);
      expect(result.status, result.stderr).toBe(0);
    } finally {
      native(['update-ref', '-d', 'refs/heads/-x']);
    }
  });

  it('blame refuses --end-of-options, which does not end its option parsing', async () => {
    const minor = Number(/^git version 2\.(\d+)/.exec(native(['--version']).stdout)?.[1] ?? 0);
    if (minor >= 55) {
      // Git 2.55.0 hands the word after the marker to setup_revisions, which reads it as an option.
      const output = join(root, 'blame-output');
      const result = native(['blame', '--end-of-options', `--output=${output}`, 'f']);
      expect(result.status).toBe(0);
      await expect(access(output)).resolves.toBeUndefined();
      // A --help-all after the marker is not a help request either.
      expect(native(['blame', '--end-of-options', '--help-all', 'f']).status).toBe(0);
    }
    // Help given before the marker still exits.
    // (Git 2.56 exits 0 after an explicit help request; earlier releases exit 129.)
    const help = native(['blame', '--help-all', '--end-of-options', 'f']);
    expect([0, 129]).toContain(help.status);
    expect(`${help.stdout}${help.stderr}`).toMatch(/^usage: git blame/);
    expect(() =>
      commandArguments('blame', [['--help-all'], ['--end-of-options'], { operand: 'f' }] as never),
    ).not.toThrow();
    for (const args of [
      [['--end-of-options'], { operand: 'HEAD' }, { operand: 'f' }],
      [['--end-of-options'], ['--'], { operand: 'f' }],
      [['--end-of-options'], { operand: '--output=x' }, { operand: 'f' }],
      [['--end-of-options'], ['--help-all'], { operand: 'f' }],
    ]) {
      expect(() => commandArguments('blame', args as never), JSON.stringify(args)).toThrow(
        GitArgumentError,
      );
    }
  });
});
