import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TypeGit } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

/** Native refusals of an empty revision, an empty pathspec or a value lost to the "--" search. */
const REFUSALS = [
  /^fatal: ambiguous argument '': unknown revision or path not in the working tree\./,
  /^fatal: bad revision '(?:\^?|\^?:|\^?[~^].*)'/,
  /^fatal: empty string is not a valid pathspec\./,
  /^fatal: option '-[^']*' must come before non-option arguments$/,
  /^fatal: ambiguous argument '(?::|~2)': unknown revision or path not in the working tree\./,
  /^error: switch `O' requires a value/,
  /^error: bad --default argument/,
];

/**
 * Refused by Git in this repository only: an earlier word resolved (without "--" a later word
 * could be a path instead), or the word names a ref that another repository may have. type-git
 * leaves these to Git.
 */
const LEFT_TO_GIT: readonly (readonly string[])[] = [
  ['HEAD', '^'],
  // "^!" negates a ref named "!", which a repository may have; this one does not.
  ['^!'],
];
/** shortlog reads these options first, so the word is only a path that this repository lacks. */
const SHORTLOG_LEFT_TO_GIT: readonly (readonly string[])[] = [
  [':', '--stat'],
  ['~2', '--stat'],
];

/** Words in the order Git sees them; `-O` and `--default` take the next word as their value. */
const CASES: readonly (readonly string[])[] = [
  [''],
  ['', 'HEAD'],
  ['HEAD', ''],
  ['', '--'],
  ['--', ''],
  ['HEAD', '--', ''],
  ['HEAD', '--', 'f', ''],
  ['--ignore-missing', ''],
  ['--ignore-missing', '', 'HEAD'],
  ['--ignore-missing', '', '--'],
  ['--ignore-missing', 'HEAD', '--', ''],
  ['', '--ignore-missing'],
  ['', '--ignore-missing', 'HEAD'],
  ['HEAD', '--ignore-missing', ''],
  ['--ignore-missing', '', '--ignore-missing'],
  ['', '--ignore-missing', '--ignore-missing'],
  ['-O', '--', 'HEAD'],
  ['-O', '--', 'HEAD', '--', 'f'],
  ['--default', '--', 'HEAD'],
  ['-O', 'f', 'HEAD'],
  ['HEAD', '--', 'f'],
  ['^'],
  ['^', '--'],
  // With files named "^", "^^HEAD" and "~1", a word after a path is a path too.
  ...LEFT_TO_GIT,
  ['f', '^'],
  ['f', '^^HEAD'],
  ['f', '~1'],
  ['HEAD', 'f', '^'],
  ['--ignore-missing', '^', 'HEAD'],
  ['^', '--ignore-missing', 'HEAD'],
  ['HEAD', '--', '^'],
  ['^^'],
  ['^^HEAD'],
  ['HEAD', '~', '--'],
  ['~1', '--'],
  ['~1', '--', 'f'],
  ['^~', 'HEAD'],
  [':', '--'],
  ['^:', '--'],
  ['^@'],
  ['@'],
  ['HEAD', '^HEAD~1'],
  ['--ignore-missing', '~', 'HEAD', '--'],
  // A word that never resolves is refused when it is reached, as a bad revision with "--" or
  // as the start of the paths without one, so a later option word fails; a later
  // --ignore-missing does not reach back to it.
  ['^^', '--ignore-missing'],
  ['^^HEAD', '--ignore-missing'],
  ['^^', '--ignore-missing', '--ignore-missing'],
  ['--ignore-missing', '^^'],
  ['~1', '--ignore-missing', '--'],
  ['~1', '--ignore-missing'],
  ['HEAD', '~1', '--ignore-missing'],
  ['HEAD', '^^', '--ignore-missing'],
  [':', '--ignore-missing'],
  ['--ignore-missing', '~1', '--ignore-missing'],
  // Without "--" a word that never resolves starts the paths, so any later option word that
  // setup_revisions reads is refused. The first option pass of log, show and whatchanged reads
  // its own options before that, and shortlog reads all of its options except the pseudo
  // revision arguments (--all, --not, ...).
  ['~1', '--stat'],
  ['~1', '--oneline'],
  ['~1', '-5'],
  ['~1', '-O', 'x'],
  ['~1', '--default', 'HEAD'],
  ['~1', '--stdin'],
  ['~2', '--stat'],
  ['~1', '--all'],
  ['~1', '--not'],
  ['~1', '--decorate'],
  ['~1', '--quiet'],
  ['~1', '--no-decorate'],
  ['HEAD', '~1', '--stat'],
  ['HEAD', '~1', '-p'],
  [':', '--stat'],
  ['^:', '--stat'],
  ['--stat', '~1'],
  ['--stat', 'HEAD', '~1'],
  ['--ignore-missing', '~1', '--stat'],
  ['~1', '--glob=refs/heads/*'],
  ['~1', '--branches'],
  ['~1', '--no-walk'],
  ['HEAD', ':', '--tags'],
  ['~1', '--all', '--ignore-missing'],
  ['~1', '--ignore-missing', '--all'],
  ['~1', '--stat', '--', 'f'],
  ['~1', '--', 'f'],
  ['HEAD', '~', '--ignore-missing', '--'],
  ['HEAD', '--ignore-missing', '~', '--'],
  [':', '--ignore-missing', '--'],
  ['^:', '--ignore-missing', '--'],
  // ":^" names the index entry "^", which this repository tracks.
  [':^', '--'],
  [':^', '--stat', '--'],
  ['^~', '--ignore-missing', 'HEAD'],
  ['HEAD', '--ignore-missing', '^^'],
  ['HEAD', '--', '~'],
  ['--all', ''],
  ['--not', ''],
  ['--stdin', ''],
  ['--ignore-missing', '--stdin', ''],
  // log, show and whatchanged reach -h in their first option pass, before any revision word.
  ['', '--ignore-missing', '-h'],
];

function tokens(words: readonly string[]): unknown[] {
  const result: unknown[] = [];
  let pendingFlag: string | undefined;
  for (const word of words) {
    if (pendingFlag !== undefined) {
      result.push([pendingFlag, word]);
      pendingFlag = undefined;
    } else if (word === '-O' || word === '--default') {
      pendingFlag = word;
    } else if (word.startsWith('-')) {
      result.push([word]);
    } else {
      result.push({ operand: word });
    }
  }
  return result;
}

describe('empty revisions, empty pathspecs and detached "--" values in revision walkers', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-revision-empty-'));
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
    for (const name of ['^', '^^HEAD', '~1']) {
      await writeFile(join(repo.workdir, name), 'path\n');
    }
    await repo.add(['f', '^', '^^HEAD', '~1']);
    await repo.commit({ message: 'two' });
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

  const commands = ['log', 'show', 'diff-tree', 'shortlog', 'whatchanged'] as const;
  it.each(commands)('%s refuses exactly what Git refuses', (command) => {
    const prefix = command === 'whatchanged' ? ['--i-still-use-this'] : [];
    if (command === 'whatchanged') {
      // Older Git has no opt-in word; its whatchanged grammar is not part of this check.
      const probe = native([command, ...prefix, '-1', 'HEAD']);
      if (probe.status !== 0) {
        return;
      }
    }
    for (const words of CASES) {
      if (
        command === 'shortlog' &&
        words.some((word) => ['--stdin', '--decorate', '--no-decorate'].includes(word))
      ) {
        // shortlog has no --stdin or --decorate option.
        continue;
      }
      if (command === 'diff-tree' && words.includes('-h')) {
        // diff-tree reads -h only after setup_revisions, so Git refuses the empty word first;
        // type-git treats -h as a help request that skips final rules (both fail, 128 vs 129).
        continue;
      }
      const label = JSON.stringify([command, ...prefix, ...words]);
      const result = native([command, ...prefix, ...words]);
      const args = [...prefix.map((word) => [word]), ...tokens(words)];
      if (result.status === 0 || (result.status === 129 && result.stdout.startsWith('usage:'))) {
        expect(() => commandArguments(command, args as never), label).not.toThrow();
        continue;
      }
      const diagnostic = result.stderr.split('\n')[0] ?? '';
      if (
        [...LEFT_TO_GIT, ...(command === 'shortlog' ? SHORTLOG_LEFT_TO_GIT : [])].some(
          (left) => JSON.stringify(left) === JSON.stringify(words),
        )
      ) {
        expect(result.status, label).toBe(128);
        expect(() => commandArguments(command, args as never), label).not.toThrow();
        continue;
      }
      if (command === 'diff-tree' && result.status === 129 && diagnostic.startsWith('usage:')) {
        // Every revision was skipped, so no tree is left; that arity check is not modeled here.
        continue;
      }
      expect(
        REFUSALS.some((pattern) => pattern.test(diagnostic)),
        `${label}: ${diagnostic}`,
      ).toBe(true);
      expect(() => commandArguments(command, args as never), label).toThrow(GitArgumentError);
    }
  });
});
