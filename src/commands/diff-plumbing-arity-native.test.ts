import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { commandArguments } from './build.js';

/**
 * After setup_revisions, diff-index needs exactly one revision and diff-files needs none. Every
 * word before "--" is a revision, so some counts are known from argv alone; the words without
 * "--" can be revisions or paths and are left to Git.
 */
type Word = string | { operand: string };
type Case = readonly [words: readonly Word[], accepted: boolean];

/** ROOT is replaced by the root commit, whose "^@" adds no revision. */
const CASES: Readonly<Record<'diff-index' | 'diff-files', readonly Case[]>> = {
  'diff-index': [
    [[], false],
    [['--cached'], false],
    [['--merge-base'], false],
    [['-m', '-p'], false],
    [['--', 'f'], false],
    [['--end-of-options', '--', 'f'], false],
    [['HEAD'], true],
    [['HEAD', '--', 'f'], true],
    [['HEAD', 'f'], true],
    [['--cached', 'HEAD'], true],
    [['^HEAD'], true],
    [['HEAD', 'HEAD', '--', 'f'], false],
    [['HEAD', 'HEAD~1', '--'], false],
    [['HEAD', '^HEAD~1', '--', 'f'], false],
    [['ROOT^@', 'HEAD', '--', 'f'], true],
    [['--ignore-missing', 'nope', 'HEAD', '--', 'f'], true],
    [['--default', 'HEAD'], true],
    [['--default', 'HEAD', '--', 'f'], true],
    [['-g', 'HEAD', 'HEAD^{tree}', '--'], true],
    [['-g', '--cached'], false],
    [['--merge'], false],
    [['--merge', 'HEAD', '--'], false],
    [['-h'], true],
    [['--help-all'], true],
    // Left to Git: a word without "--" can be a path, and refs and stdin are read at runtime.
    [['HEAD', 'HEAD'], true],
    [['f'], true],
    [['HEAD..HEAD', '--'], true],
    [['--ignore-missing', 'nope', '--', 'f'], true],
    [['--all', '--', 'f'], true],
    [['--branches=nomatch', '--', 'f'], true],
    [['--tags', '--', 'f'], true],
    [['--remotes', '--', 'f'], true],
    [['--glob=nomatch', '--', 'f'], true],
    [['--reflog', '--', 'f'], true],
    [['--alternate-refs', '--', 'f'], true],
    [['--indexed-objects', '--', 'f'], true],
    [['--bisect', '--', 'f'], true],
    [['--stdin'], true],
    // "^@" alone is ^HEAD, one revision.
    [['HEAD', '^@', '--'], false],
    [['^@', '--', 'f'], true],
    // Without "--", two words before an option are two revisions or a revision and a path; a
    // path makes every later word a path, so the option dies.
    [['HEAD', 'f', '-p'], false],
    [['HEAD', 'HEAD~1', '-p'], false],
    [['HEAD', 'f', '--', 'f'], false],
    [['HEAD', '-p', 'f'], true],
    [['-p', 'HEAD', 'f'], true],
    [['HEAD', 'ROOT^@', '-p'], true],
    [['--ignore-missing', 'HEAD', 'nope', '-p'], true],
    [['-g', 'HEAD', 'HEAD', '-p', '--'], true],
    [['HEAD', '^@', '-p'], false],
    [['HEAD', 'f', '--cached'], false],
    [['HEAD', 'f', '--end-of-options'], false],
    [['^@', '-p'], true],
    [['HEAD', '--end-of-options', 'f'], true],
    // --ignore-missing, -g and a lone "-" after the words are option words like any other.
    [['HEAD', 'f', '--ignore-missing'], false],
    [['HEAD', 'f', '-g'], false],
    [['HEAD', 'f', '-'], false],
    [['HEAD', 'f', '--ignore-missing', 'nope', '-p'], false],
    [['HEAD', 'f', '--walk-reflogs'], false],
    [['--end-of-options', 'HEAD', 'f', '-'], false],
    // Left to Git: a help word anywhere (after a path Git dies), words after --ignore-missing or
    // -g, which may be dropped or walked instead of becoming paths, and a lone "-" after a
    // single word (a usage error).
    [['HEAD', 'f', '-h'], true],
    [['HEAD', '--ignore-missing', 'nope', '-p'], true],
    [['HEAD', '-g', 'f', '-p'], true],
    [['HEAD', '-'], true],
    [['--end-of-options', 'HEAD', '-'], true],
    [['HEAD', '--ignore-missing', 'nope', '-'], true],
    [['HEAD', '-g', 'HEAD', '-p'], true],
    [['HEAD', '--', 'f', '-'], true],
  ],
  'diff-files': [
    [[], true],
    [['f'], true],
    [['--', 'f'], true],
    [['-q', '--', 'f'], true],
    [['HEAD', '--', 'f'], false],
    [['HEAD', '--'], false],
    [['^HEAD', '--'], false],
    [['--end-of-options', 'HEAD', '--', 'f'], false],
    [['ROOT^@', '--', 'f'], true],
    [['ROOT^@', 'HEAD', '--', 'f'], false],
    [['--ignore-missing', 'nope', '--', 'f'], true],
    [['--default', 'HEAD'], false],
    [['--default', 'HEAD', '--', 'f'], false],
    [['--default', 'nope'], false],
    [['--default', 'HEAD', '--reflog'], false],
    [['--merge'], false],
    [['--merge', '--', 'f'], false],
    // A revision word or a ref-listing option marks revision input as seen even when it adds
    // nothing, and then setup_revisions skips --default.
    [['--default', 'HEAD', 'ROOT^@', '--', 'f'], true],
    [['--default', 'HEAD', 'ROOT^@'], true],
    [['--default', 'HEAD', '--ignore-missing', 'nope', '--', 'f'], true],
    [['--default', 'HEAD', '--tags'], true],
    [['--default', 'HEAD', '--remotes'], true],
    [['--default', 'HEAD', '--bisect'], true],
    [['--default', 'HEAD', '--glob=nomatch'], true],
    [['--default', 'nope', '--tags'], true],
    // After -g a revision goes to the reflog walk, not to the pending list.
    [['-g', 'HEAD', '--'], true],
    [['-g', '--default', 'HEAD'], true],
    // Left to Git: a word without "--" can be a path, and refs and stdin are read at runtime.
    [['HEAD'], true],
    [['--all'], true],
    [['--default', 'HEAD', '--stdin'], true],
    [['^@', '--'], false],
    [['^@'], true],
    // Without "--", a word before an option is a revision or a path; a path makes every later
    // word a path, so the option dies.
    [['f', '-p'], false],
    [['f', '-q'], false],
    [['f', '--base'], false],
    [['f', '--all'], false],
    [['HEAD', '-p'], false],
    [['-p', 'f'], true],
    [['ROOT^@', '-p'], true],
    [['--ignore-missing', 'f', '-p'], true],
    [['-g', 'HEAD', '-p'], true],
    [['^@', '-p'], false],
    [['f', '-1'], false],
    [['HEAD', '-1'], false],
    [['f', '--default', 'HEAD'], false],
    [['f', '--end-of-options'], false],
    [['--end-of-options', 'f'], true],
    // --ignore-missing, -g and a lone "-" after a word are option words like any other.
    [['f', '--ignore-missing'], false],
    [['f', '--ignore-missing', '-p'], false],
    [['HEAD', '-g'], false],
    [['f', '-g', '-p'], false],
    [['f', '-'], false],
    [['f', '-', '-p'], false],
    [['f', '--walk-reflogs'], false],
    [['f', '-g', '--ignore-missing', '-p'], false],
    [['nope', '--ignore-missing', '-p'], false],
    // Left to Git: a help word anywhere (after a path Git dies), words after --ignore-missing or
    // -g, which may be dropped or walked instead of becoming paths, and a lone "-" with no word
    // before it (a usage error) or after "--" (a path).
    [['HEAD', '-h'], true],
    [['f', '-h'], true],
    [['-h', 'f', '-p'], true],
    [['--ignore-missing', 'nope', '-p'], true],
    [['--ignore-missing', 'f', '-'], true],
    [['-g', 'f', '-p'], true],
    [['--ignore-missing', 'nope', '--ignore-missing', '-p'], true],
    [['-g', '-g', 'HEAD', '-p'], true],
    [['--walk-reflogs', 'HEAD', '-p'], true],
    [['-'], true],
    [['--', 'f', '-'], true],
  ],
};

const VALUED = new Set(['--default']);

function tokens(words: readonly string[]): unknown[] {
  const result: unknown[] = [];
  let pending: string | undefined;
  for (const word of words) {
    if (pending !== undefined) {
      result.push([pending, word]);
      pending = undefined;
    } else if (word.startsWith('--') && word.includes('=')) {
      const at = word.indexOf('=');
      result.push([word.slice(0, at), word.slice(at + 1)]);
    } else if (VALUED.has(word)) {
      pending = word;
    } else if (word === '--' || (word.startsWith('-') && word !== '-')) {
      result.push([word]);
    } else {
      result.push({ operand: word });
    }
  }
  return result;
}

describe('diff-index and diff-files revision counts', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  let rootCommit: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-diff-plumbing-arity-'));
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

  it.each([
    'diff-index',
    'diff-files',
  ] as const)('%s refuses only counts Git refuses', (command) => {
    for (const [words, accepted] of CASES[command]) {
      const plain = words.map((word) =>
        (typeof word === 'string' ? word : word.operand).replace('ROOT', rootCommit),
      );
      const label = JSON.stringify([command, ...plain]);
      const result = native([command, ...plain]);
      const build = () => commandArguments(command, tokens(plain) as never);
      if (accepted) {
        expect(build, label).not.toThrow();
      } else {
        expect(build, label).toThrow(/\[diff-(index|files)\./);
        expect(result.status, label).not.toBe(0);
      }
      if (result.status === 0) {
        expect(accepted, label).toBe(true);
      }
    }
  });
});
