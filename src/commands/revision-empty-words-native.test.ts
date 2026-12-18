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

/** Native refusals of an empty revision, an empty pathspec or a value lost to the "--" search. */
const REFUSALS = [
  /^fatal: ambiguous argument '': unknown revision or path not in the working tree\./,
  /^fatal: bad revision '(?:\^?|\^?:|\^?\..*|\^?[~^].*)'/,
  /^fatal: bad revision '[^']*\.\.[^']*'/,
  /^fatal: empty string is not a valid pathspec\./,
  /^fatal: option '-[^']*' must come before non-option arguments$/,
  /^fatal: bad revision '[^']*\^-[^']*'/,
  /^fatal: ambiguous argument '(?::|~2|\.[^']*|[^']*\.\.[^']*|[^']*\^-[^']*)': unknown revision or path not in the working tree\./,
  /^error: switch `O' requires a value/,
  /^error: bad --default argument/,
];

/**
 * Refused by Git in this repository, but left to Git by type-git: without "--" a later word could
 * be a path instead (it is one only because the earlier word resolved), a range word with ":" or
 * "{" may still name one object as a whole (an index path or a "^{/...}" search with ".."), or the
 * word names a ref that another repository may have.
 */
const LEFT_TO_GIT: readonly (readonly string[])[] = [
  ['HEAD', '^'],
  [':..HEAD', '--'],
  ['HEAD:a..b', '--'],
  // Split at the first "..": the right side "HEAD..HEAD" is not a name type-git can rule out.
  ['HEAD..HEAD..HEAD', '--'],
  // "^!" negates a ref named "!", which a repository may have; this one does not.
  ['^!'],
];
/** shortlog reads these options first, so the word is only a path that this repository lacks. */
const SHORTLOG_LEFT_TO_GIT: readonly (readonly string[])[] = [
  [':', '--stat'],
  ['~2', '--stat'],
  ['HEAD..~1', '--stat'],
  ['HEAD...^', '-5'],
  ['HEAD', '..', '--stat'],
  ['..', '-5'],
  ['HEAD', 'HEAD^-0', '--stat'],
  ['HEAD', 'HEAD^-0', '-5'],
  ['--ignore-missing', 'HEAD', 'HEAD^-0', '--stat'],
  ['.x', '--stat'],
  // Git 2.55 shortlog consumes --end-of-options in its own option loop, so setup_revisions never
  // reads it after the word; Git 2.43 keeps it for setup_revisions, which refuses it there.
  ['~1', '--end-of-options'],
  ['HEAD', '~1', '--end-of-options'],
  ['HEAD', '^', '--end-of-options'],
  // shortlog reads these options itself, so this is the bare "^" after a resolved word, as above.
  ['HEAD', '^', '--oneline'],
  ['HEAD', '^', '-5'],
];

/** Words in the order Git sees them; `-O` and `--default` take the next word as their value. */
const CASES: readonly (readonly string[])[] = [
  // --ignore-missing does not skip a "^-" parent number that strtol_i rejects.
  ['--ignore-missing', 'HEAD^-0', '--'],
  ['--ignore-missing', '^HEAD^-0'],
  ['--ignore-missing', 'HEAD^-1x', '--'],
  ['--ignore-missing', 'HEAD', 'HEAD^-0', '--stat'],
  ['HEAD^-0', '--ignore-missing', '--'],
  ['--ignore-missing', 'HEAD^-1', '--'],
  ['HEAD^-2147483648', '--'],
  ['HEAD^--1', '--'],
  // No ref name component or object name starts with ".".
  ['./', '--'],
  ['^./'],
  ['.~1', '--'],
  ['^.~1'],
  ['.x:f', '--'],
  ['HEAD', './', '--stat'],
  ['.x', '--stat'],
  ['--ignore-missing', '.x', '--'],
  // A ":" or "{" after the first ".." cannot make the whole word one object name.
  ['HEAD..^{tree}', '--'],
  ['~1..HEAD:f', '--'],
  ['HEAD..~1:f', '--'],
  ['HEAD...~1^{tree}', '--'],
  ['~1:a..b', '--'],
  // setup_revisions reads every word after --end-of-options as a revision.
  ['--end-of-options', 'HEAD'],
  ['--end-of-options', 'HEAD', '--', 'f'],
  ['-p', '--end-of-options', 'HEAD'],
  ['~1', '--end-of-options'],
  ['HEAD', '~1', '--end-of-options'],
  ['--ignore-missing', '~1', '--end-of-options'],
  ['HEAD', '^', '--end-of-options'],
  ['--end-of-options', '~1', '--'],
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
  // Ranges: an empty side means HEAD; a side that is ":" or starts with "^", "~" or "." never
  // resolves.
  ['^..'],
  ['^..', '--'],
  ['^..HEAD'],
  ['^...HEAD'],
  ['^HEAD~1..HEAD', '--'],
  ['..^', '--'],
  ['HEAD..^', '--'],
  ['HEAD...^', '--'],
  ['HEAD..~1', '--'],
  ['~1..HEAD', '--'],
  ['HEAD..^^', '--'],
  ['HEAD^..'],
  ['HEAD^..', '--'],
  ['HEAD..', '--'],
  ['..HEAD', '--'],
  ['..', '--'],
  ['...', '--'],
  ['....', '--'],
  ['.....', '--'],
  ['HEAD....', '--'],
  ['....HEAD', '--'],
  ['.x..HEAD', '--'],
  ['--ignore-missing', '^..'],
  ['--ignore-missing', 'HEAD..^', '--'],
  ['HEAD', '--', '^..'],
  ['HEAD..^!', '--'],
  ['^-1..HEAD'],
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
  // A range with a side that never resolves fails as a whole word in the same way.
  ['HEAD..~1', '--stat'],
  ['HEAD...^', '-5'],
  ['HEAD....', '--all'],
  ['^..HEAD', '--stat'],
  ['HEAD..HEAD', '--stat'],
  // A bare "^" is always a bad revision, also before a later option.
  ['HEAD', '^', '--oneline'],
  ['HEAD', '^', '-5'],
  ['--ignore-missing', 'HEAD', '^', '--stat'],
  // Without "--" a bare ".." is a path, so a later option is refused, even after --ignore-missing.
  ['HEAD', '..', '--stat'],
  ['..', '-5'],
  ['--ignore-missing', 'HEAD', '..', '--all'],
  ['HEAD', '..', '--stat', '--'],
  ['HEAD', '...', '--stat'],
  // A lone "." never resolves either: a later option is refused, and before "--" it is a bad
  // revision.
  ['HEAD', '.', '--oneline'],
  ['.', '-5'],
  ['HEAD', '.', '--stat', '--'],
  ['HEAD', '.', '--'],
  ['^.'],
  ['--ignore-missing', 'HEAD', '.', '--oneline'],
  ['--', '.'],
  ['HEAD', '--', '.'],
  // "<rev>^-<n>" needs a positive int <n> (strtol_i); anything else never resolves.
  ['HEAD', 'HEAD^-0', '--stat'],
  ['HEAD', 'HEAD^-0', '-5'],
  ['HEAD', 'HEAD^-1', '--stat'],
  ['HEAD^-0', '--'],
  ['^HEAD^-0'],
  ['HEAD^-00', '--'],
  ['HEAD^-1x', '--'],
  ['HEAD^-+1', '--'],
  ['HEAD^- 1', '--'],
  ['HEAD^-01', '--'],
  ['HEAD^-', '--'],
  ['HEAD^-1..HEAD', '--'],
  ['--ignore-missing', 'HEAD..~1', '--stat'],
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
    repo = await tg.init(createContext({ home: root, inheritEnv: false, env }), join(root, 'repo'));
    await writeFile(join(repo.workdir, 'f'), 'one\n');
    await tg.add(repo, 'f');
    await tg.commit(repo, { message: 'one' });
    await writeFile(join(repo.workdir, 'f'), 'two\n');
    for (const name of ['^', '^^HEAD', '~1']) {
      await writeFile(join(repo.workdir, name), 'path\n');
    }
    await tg.add(repo, ['f', '^', '^^HEAD', '~1']);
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
        words.some((word) => ['--stdin', '--decorate', '--no-decorate', '-p'].includes(word))
      ) {
        // shortlog has no --stdin, --decorate or -p option.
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
      if (/^fatal: ambiguous argument '\.{3,}': both revision and filename/.test(diagnostic)) {
        // On Windows a run of dots names the current directory, so Git finds the word as a path
        // too; elsewhere it is only the range HEAD...HEAD. That depends on the platform, so it is
        // left to Git.
        expect(() => commandArguments(command, args as never), label).not.toThrow();
        continue;
      }
      if (
        [...LEFT_TO_GIT, ...(command === 'shortlog' ? SHORTLOG_LEFT_TO_GIT : [])].some(
          (left) => JSON.stringify(left) === JSON.stringify(words),
        ) &&
        // diff-tree needs a tree, so a second "^" fails whether or not "HEAD" resolves.
        !(command === 'diff-tree' && JSON.stringify(words) === '["HEAD","^"]')
      ) {
        expect(result.status, label).toBe(128);
        expect(() => commandArguments(command, args as never), label).not.toThrow();
        continue;
      }
      if (
        command === 'diff-tree' &&
        result.status === 129 &&
        diagnostic.startsWith('usage:') &&
        (words.includes('--ignore-missing') || words[0] === 'f') &&
        // A second "^^HEAD" or "^" is a bad revision, or a path that leaves no tree.
        !(words[0] === 'f' && (words[1] === '^^HEAD' || words[1] === '^'))
      ) {
        // --ignore-missing skipped every revision, or the words were paths because "f" names no
        // revision, so no tree is left; whether a word names a revision is decided at runtime.
        // "~1" never resolves, so it always leaves no tree here (or is an ambiguous argument when
        // no such file exists); type-git does not model that and leaves it to Git. Only empty
        // words after --ignore-missing are known to add no tree from argv alone.
        const end = words.indexOf('--');
        const revisions = words
          .slice(0, end < 0 ? undefined : end)
          .filter((word, index, list) => !word.startsWith('-') && list[index - 1] !== '--default');
        if (
          words.includes('--ignore-missing') &&
          revisions.length > 0 &&
          revisions.every((word) => word === '')
        ) {
          expect(() => commandArguments(command, args as never), label).toThrow(GitArgumentError);
        } else {
          expect(() => commandArguments(command, args as never), label).not.toThrow();
        }
        continue;
      }
      if (command === 'diff-tree' && result.status === 129 && diagnostic.startsWith('usage:')) {
        // A -h left over after setup_revisions prints the usage, which type-git treats as help;
        // otherwise no tree is left, a usage error.
        if (words.includes('-h')) {
          expect(() => commandArguments(command, args as never), label).not.toThrow();
        } else {
          expect(() => commandArguments(command, args as never), label).toThrow(GitArgumentError);
        }
        continue;
      }
      expect(
        REFUSALS.some((pattern) => pattern.test(diagnostic)),
        `${label}: ${diagnostic}`,
      ).toBe(true);
      expect(() => commandArguments(command, args as never), label).toThrow(GitArgumentError);
    }
  });

  it('refuses describe-like words that Git 2.49 and later never resolve', () => {
    const version = /(\d+)\.(\d+)/.exec(native(['version']).stdout) ?? [];
    if (Number(version[1]) * 1000 + Number(version[2]) < 2049) {
      // Older Git reads any "<name>-g<hex>" as describe output; type-git follows recent Git.
      return;
    }
    const abbrev = native(['rev-parse', '--short=7', 'HEAD']).stdout.trim();
    for (const command of ['log', 'show', 'diff-tree', 'shortlog'] as const) {
      for (const words of [
        [`~x-1-g${abbrev}`, '--'],
        [`^~x-1-g${abbrev}`],
        [`.x-1-g${abbrev}`, '--'],
        [`HEAD..~x-1-g${abbrev}`, '--'],
      ]) {
        const label = JSON.stringify([command, ...words]);
        expect(native([command, ...words]).stderr, label).toMatch(/^fatal: bad revision /);
        expect(() => commandArguments(command, tokens(words) as never), label).toThrow(
          GitArgumentError,
        );
      }
    }
  });

  it('keeps option tokens and a raw "--" out of the words after --end-of-options', () => {
    for (const command of ['log', 'show', 'diff-tree', 'shortlog'] as const) {
      for (const args of [
        // setup_revisions would take it as the path separator; ["--"] spells that.
        [['--end-of-options'], { operand: 'HEAD' }, { operand: '--' }],
        // Git reads a later option word as a revision, not as the option.
        [['--end-of-options'], { operand: 'HEAD' }, ['--stat']],
        [['--end-of-options'], { operand: 'HEAD' }, ['-n', '1']],
      ]) {
        expect(() => commandArguments(command, args as never), JSON.stringify(args)).toThrow(
          GitArgumentError,
        );
      }
      // "--" still ends the revisions there, and help given before the marker still exits.
      expect(() =>
        commandArguments(command, [['--end-of-options'], { operand: 'HEAD' }, ['--']] as never),
      ).not.toThrow();
    }
    expect(() =>
      commandArguments('log', [['-h'], ['--end-of-options'], { operand: 'HEAD' }, ['--stat']]),
    ).not.toThrow();
  });

  it('refuses a dash word after --end-of-options once an earlier word never resolves', () => {
    const marker = ['--end-of-options'];
    const refused: readonly (readonly [string, readonly unknown[]])[] = [
      ...(['log', 'show', 'diff-tree', 'diff-index', 'diff-files'] as const).flatMap(
        (command) =>
          [
            // The failing word starts the paths, and verify_filename refuses the dash word.
            [command, [marker, { operand: 'HEAD' }, { operand: '~1' }, { operand: '-p' }]],
            [command, [marker, { operand: '~1' }, { operand: '-p' }]],
          ] as const,
      ),
      // A word that starts with "^" and never resolves is a bad revision; where it would be a
      // path instead, diff-index and diff-tree are left without a tree.
      ['diff-index', [{ operand: 'HEAD' }, { operand: '^^' }]],
      ['diff-tree', [{ operand: 'HEAD' }, { operand: '^^' }]],
      // --ignore-missing does not skip a malformed parent number.
      ['diff-index', [['--ignore-missing'], { operand: 'HEAD^-0' }, ['--']]],
      ['diff-files', [['--ignore-missing'], { operand: 'HEAD^-0' }, ['--']]],
      // A lone "^" as the second word is a bad revision, or a path that leaves no tree.
      ['diff-index', [{ operand: 'HEAD' }, { operand: '^' }]],
      ['diff-tree', [{ operand: 'HEAD' }, { operand: '^' }]],
      // A malformed parent number starts the paths even after --ignore-missing, and so does a
      // bare "..", which is the parent directory without "--".
      [
        'diff-tree',
        [
          ['--ignore-missing'],
          { operand: 'HEAD' },
          marker,
          { operand: 'HEAD^-0' },
          { operand: '-x' },
        ],
      ],
      ['log', [marker, { operand: 'HEAD' }, { operand: '..' }, { operand: '-x' }]],
      [
        'log',
        [['--ignore-missing'], marker, { operand: 'HEAD' }, { operand: '..' }, { operand: '-x' }],
      ],
      ['shortlog', [['--ignore-missing'], { operand: 'HEAD' }, { operand: 'HEAD^-0' }, ['--all']]],
      // Git reads the revisions before a later -h.
      ['diff-files', [['--ignore-missing'], { operand: 'HEAD^-0' }, ['-h'], ['--']]],
      ['diff-index', [['--ignore-missing'], { operand: 'HEAD^-0' }, ['-h'], ['--']]],
      // A range whose side cannot resolve falls back to the "^-" check of the whole word.
      ['log', [{ operand: '.x..HEAD:f^-0' }, ['--']]],
      ['log', [['--ignore-missing'], { operand: 'HEAD^-0..HEAD:f' }, ['--']]],
    ];
    // A ref named "-p" or a file named "^^" may exist, so these depend on the repository.
    const leftToGit: readonly (readonly [string, readonly unknown[]])[] = [
      ['log', [marker, { operand: 'HEAD' }, { operand: '-p' }]],
      ['diff-index', [marker, { operand: 'HEAD' }, { operand: '-p' }]],
      ['log', [{ operand: 'HEAD' }, { operand: '^^' }]],
      ['diff-files', [{ operand: 'HEAD' }, { operand: '^^' }]],
    ];
    // After a tree, "f" names no revision and starts the paths, so a later "^^" is a path; Git
    // accepts it once a file of that name exists.
    const afterPath = [{ operand: 'HEAD' }, { operand: 'f' }, { operand: '^^' }];
    for (const command of ['diff-index', 'diff-tree'] as const) {
      expect(() => commandArguments(command, afterPath as never), command).not.toThrow();
    }
    const words = (args: readonly unknown[]) =>
      args.flatMap((arg) => (Array.isArray(arg) ? arg : [(arg as { operand: string }).operand]));
    // --ignore-missing skips a word that only fails the lookup.
    const accepted: readonly (readonly [string, readonly unknown[]])[] = [
      ['shortlog', [['--ignore-missing'], { operand: 'HEAD' }, { operand: '.x' }, ['--all']]],
      [
        'diff-tree',
        [
          ['--ignore-missing'],
          { operand: 'HEAD' },
          marker,
          { operand: 'HEAD^-1' },
          { operand: '-x' },
        ],
      ],
    ];
    for (const [command, args] of accepted) {
      const label = JSON.stringify([command, ...words(args)]);
      expect(native([command, ...words(args)]).status, label).toBe(0);
      expect(() => commandArguments(command as never, args as never), label).not.toThrow();
    }
    for (const [command, args] of [...refused, ...leftToGit]) {
      const label = JSON.stringify([command, ...words(args)]);
      expect(native([command, ...words(args)]).status, label).not.toBe(0);
      const check = expect(() => commandArguments(command as never, args as never), label);
      if (refused.some(([name, list]) => name === command && list === args)) {
        check.toThrow(GitArgumentError);
      } else {
        check.not.toThrow();
      }
    }
  });

  /** diff-tree reads -h only after setup_revisions, and without --stdin it needs a tree. */
  const DIFF_TREE_CASES: readonly (readonly string[])[] = [
    [],
    ['-p'],
    ['-r', '--', 'f'],
    ['--not'],
    ['--all'],
    ['--branches'],
    ['--default', 'HEAD'],
    ['--stdin'],
    ['-h'],
    ['--help-all'],
    ['HEAD', '-h'],
    ['-h', 'HEAD'],
    ['', '-h'],
    ['-h', ''],
    ['^', '-h'],
    ['-h', '^^HEAD', '--'],
    ['HEAD', '--', '', '-h'],
    ['--stdin', '-h'],
    // setup_revisions reads -h too, after a word that never resolves.
    ['~1', '--stat', '-h'],
    [':', '-h'],
    ['~1', '-h'],
    ['HEAD..~1', '-h'],
    ['--ignore-missing', '~1', '-h'],
    ['HEAD', '..', '-h'],
    ['HEAD', '^', '-h'],
    ['HEAD', 'HEAD^-0', '-h'],
    ['HEAD', '.', '-p'],
    // --end-of-options after such a word is refused like any other option.
    ['HEAD', '..', '--end-of-options'],
    ['HEAD', '^', '--end-of-options'],
    ['HEAD', ':', '--end-of-options'],
    ['HEAD', 'HEAD^-0', '--end-of-options'],
    ['--ignore-missing', 'HEAD', '..', '--end-of-options'],
    ['HEAD', '..', '--end-of-options', '--'],
    ['HEAD', '--end-of-options'],
  ];
  it('diff-tree refuses a missing tree, and the revision errors that precede a later -h', () => {
    for (const words of DIFF_TREE_CASES) {
      const label = JSON.stringify(['diff-tree', ...words]);
      const result = native(['diff-tree', ...words]);
      const args = tokens(words);
      // Git prints the usage for a -h (on stdout only for a sole -h in Git 2.55.0); type-git
      // treats every -h as help, but Git refuses the revision words before it reaches a later -h.
      const usage =
        result.status === 129 && `${result.stdout}${result.stderr}`.startsWith('usage:');
      if (result.status === 0 || (usage && words.includes('-h')) || words[0] === '--help-all') {
        expect(() => commandArguments('diff-tree', args as never), label).not.toThrow();
        continue;
      }
      expect(result.status, label).not.toBe(0);
      expect(() => commandArguments('diff-tree', args as never), label).toThrow(GitArgumentError);
    }
  });

  /** blame reads --ignore-missing in its option pass, so it applies wherever it appears. */
  const BLAME_CASES: readonly (readonly string[])[] = [
    ['', 'f'],
    ['--ignore-missing', '', 'f'],
    ['', '--ignore-missing', 'f'],
    ['--ignore-missing', '', '', 'f'],
    ['--ignore-missing', 'HEAD', '', 'f'],
    ['--ignore-missing', 'f', ''],
    ['--ignore-missing', ''],
    ['--ignore-missing', 'HEAD', 'f', ''],
    ['--ignore-missing', '', '--', 'f'],
    ['--ignore-missing', '', '--', ''],
    ['--ignore-missing', 'HEAD', '--', ''],
    ['--ignore-missing', '--', '', 'f'],
    ['--ignore-missing', '--', 'f', ''],
    ['--ignore-missing', '--', '', 'HEAD'],
    ['--ignore-missing', '^', 'f'],
  ];
  /**
   * Refused by Git only because the final word names a revision: "<path> <rev>" then makes the
   * empty first word the path. Whether a word names a revision is decided at runtime.
   */
  const BLAME_LEFT_TO_GIT: readonly (readonly string[])[] = [['--ignore-missing', '', 'HEAD']];
  it('blame with --ignore-missing refuses an empty path but not an empty revision', () => {
    for (const words of [...BLAME_CASES, ...BLAME_LEFT_TO_GIT]) {
      const label = JSON.stringify(['blame', ...words]);
      const result = native(['blame', ...words]);
      const args = tokens(words);
      if (result.status === 0) {
        expect(() => commandArguments('blame', args as never), label).not.toThrow();
        continue;
      }
      if (BLAME_LEFT_TO_GIT.some((left) => JSON.stringify(left) === JSON.stringify(words))) {
        expect(result.status, label).toBe(128);
        expect(() => commandArguments('blame', args as never), label).not.toThrow();
        continue;
      }
      expect(() => commandArguments('blame', args as never), label).toThrow(GitArgumentError);
    }
  });

  it('stash list leaves empty words to Git, which reads them only when a stash exists', async () => {
    const words: readonly (readonly string[])[] = [
      [''],
      ['--', ''],
      ['^'],
      ['--ignore-missing', ''],
    ];
    // Without refs/stash, list_stash returns before running log, so every word is accepted.
    for (const list of words) {
      const label = JSON.stringify(['stash', 'list', ...list]);
      expect(native(['stash', 'list', ...list]).status, label).toBe(0);
      expect(() => commandArguments('stash list', tokens(list) as never), label).not.toThrow();
    }
    await writeFile(join(repo.workdir, 'f'), 'three\n');
    expect(native(['stash', 'push', '-q']).status).toBe(0);
    // With a stash, the words reach log before refs/stash, so an empty one is refused there.
    expect(native(['stash', 'list', '']).status).not.toBe(0);
    expect(native(['stash', 'list', '--ignore-missing', '']).status).toBe(0);
  });
});
