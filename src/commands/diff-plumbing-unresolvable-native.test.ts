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
 * diff-index and diff-files hand every word to setup_revisions first, their own options included.
 * A word that never resolves, or a bare "..", is refused once an option word follows it: with
 * "--" Git dies with "bad revision" at the word, and without one the word starts the paths, so
 * the option dies as an option after a non-option argument (or the word as an ambiguous
 * argument). The repository tracks a file named "~1", so both paths are taken.
 */
const REFUSED: Readonly<Record<'diff-index' | 'diff-files', readonly (readonly string[])[]>> = {
  'diff-index': [
    ['~1', '-p'],
    ['~2', '-p'],
    [':', '-p'],
    ['~1', '--cached'],
    ['~1', '-m'],
    ['~1', '--merge-base'],
    ['~1', '--ignore-missing'],
    ['~1', '-h'],
    ['HEAD', '~1', '--help'],
    ['HEAD..~1', '-p'],
    ['~1^@', '-p'],
    ['HEAD^@', '~1', '-p'],
    ['HEAD^@', '^', '-p'],
    ['-g', '~2', '-p'],
    ['-g', 'HEAD', '^', '-p'],
    ['-p', '~2', '--cached'],
    ['HEAD', '^', '--ignore-missing'],
    ['..', '-p'],
    ['..', '--cached'],
    ['--ignore-missing', '..', '-p'],
    ['-g', 'HEAD', '..', '-p'],
    ['HEAD', '..', '--ignore-missing'],
  ],
  'diff-files': [
    ['~1', '--ignore-missing'],
    ['~1', '--ignore-missing', '-p'],
    ['~1', '-h'],
    ['~1', '--help'],
    ['~1^@', '-p'],
    ['HEAD^@', '~1', '-p'],
    ['HEAD^@', '..', '-p'],
    ['-g', '~1', '-p'],
    ['-g', '~2', '-p'],
    ['..', '--ignore-missing'],
    ['--ignore-missing', '..', '-p'],
  ],
};

/** Accepted by both: --ignore-missing before the word skips it, and after "--" it is a path. */
const ACCEPTED: Readonly<Record<'diff-index' | 'diff-files', readonly (readonly string[])[]>> = {
  'diff-index': [
    ['HEAD', '-p'],
    ['-p', 'HEAD', '--', '~1'],
    ['HEAD', '--ignore-missing', '~2', '-p'],
    ['HEAD', '--ignore-missing', '^^', '-p'],
    ['--ignore-missing', 'HEAD', 'HEAD..~1', '-p'],
    ['-S', '..', 'HEAD', '-p'],
    ['HEAD', '--', '^^', '-p'],
    ['HEAD^@', '-p'],
  ],
  'diff-files': [
    ['-p'],
    ['-q', '~1'],
    ['-p', '--', '~1'],
    ['--ignore-missing', '~2', '-p'],
    ['--', '^^', '-p'],
  ],
};

function tokens(words: readonly string[]): unknown[] {
  const separator = words.indexOf('--');
  const result: unknown[] = [];
  for (let index = 0; index < words.length; index++) {
    const word = words[index] ?? '';
    if (word === '-S') {
      result.push([word, words[++index]]);
    } else if (word.startsWith('-') && (separator < 0 || index <= separator)) {
      result.push([word]);
    } else {
      result.push({ operand: word });
    }
  }
  return result;
}

describe('diff-index and diff-files refuse an option after a word that never resolves', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-diff-plumbing-unresolvable-'));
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
    await writeFile(join(repo.workdir, '~1'), 'path\n');
    await tg.add(repo, ['f', '~1']);
    await tg.commit(repo, { message: 'one' });
    await writeFile(join(repo.workdir, 'f'), 'two\n');
    await tg.add(repo, 'f');
    await tg.commit(repo, { message: 'two' });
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

  it.each(['diff-index', 'diff-files'] as const)('%s', (command) => {
    for (const words of REFUSED[command]) {
      const label = JSON.stringify([command, ...words]);
      const result = native([command, ...words]);
      expect(result.status, `${label}: ${result.stderr}`).toBe(128);
      expect(() => commandArguments(command, tokens(words) as never), label).toThrow(
        /option-after-(?:unresolvable-revision|dotdot)/,
      );
    }
    for (const words of ACCEPTED[command]) {
      const label = JSON.stringify([command, ...words]);
      const result = native([command, ...words]);
      expect(result.status, `${label}: ${result.stderr}`).toBe(0);
      expect(() => commandArguments(command, tokens(words) as never), label).not.toThrow();
    }
  });
});
