import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { processEnv } from '../../test/support/env.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { command as strictCommand } from '../strict/index.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

// Releases whose native parser some comparisons need: --max-count-oldest (2.55), the
// empty-pickaxe refusal (2.49), and a --file= that survives --no-file as a conflicting commit
// message source (2.52; earlier --no-file dropped it). Each gate names the first release observed
// to match, measured on Git 2.25, 2.26, 2.30 and every release from 2.36 to 2.55; a gate at 2.36
// may hold earlier, since 2.31 to 2.35 were not run. Cases without a gate match on all of them.
const maxCountOldest = gitAtLeast(2, 55);
const emptyPickaxe = gitAtLeast(2, 49);
const filenameConflict = gitAtLeast(2, 52);
/**
 * Output-format words that Git before 2.42 parses differently: it did not know --no-no-patch,
 * and it checked -s against --name-only, --name-status and --check on the final state instead of
 * letting a later format replace -s.
 */
const OUTPUT_FORMATS_SINCE_2_42 = new Set([
  '--name-only -s',
  '--name-status -s',
  '--check -s',
  '--name-only --name-status -s',
  '-s --name-only --stat',
  '-s --name-only --dirstat',
  '-s --name-only --cumulative',
  '-s --name-only --dirstat-by-file',
]);
describe('revision and diff parser constraints', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-revision-diff-'));
    env = {
      ...processEnv(),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      LC_ALL: 'C',
      GIT_CONFIG_GLOBAL: join(root, 'global'),
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    await writeFile(join(root, 'global'), '');
    repo = await tg.init(createContext({ home: root, inheritEnv: false, env }), join(root, 'repo'));
    await writeFile(join(repo.workdir, 'tracked'), 'one\n');
    await tg.add(repo, 'tracked');
    await tg.commit(repo, { message: 'initial' });
    await writeFile(join(repo.workdir, 'tracked'), 'two\n');
    await tg.add(repo, 'tracked');
    await tg.commit(repo, { message: 'second' });
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const direct = (args: string[]) =>
    spawnSync('git', ['-C', repo.workdir, ...args], {
      env,
      input: '',
      encoding: 'utf8',
      timeout: 10000,
    });
  const compare = (command: GitCommandName, args: readonly unknown[], argv: string[]) => {
    const actual = direct([command, ...argv]);
    if (actual.status === 0) {
      expect(commandArguments(command, args), argv.join(' ')).toEqual([command, ...argv]);
    } else {
      expect(() => commandArguments(command, args), `${argv.join(' ')}: ${actual.stderr}`).toThrow(
        GitArgumentError,
      );
    }
  };
  it('accepts bare unpacked traversal and rejects its removed attached-value form', () => {
    for (const command of [
      'log',
      'show',
      'diff',
      'diff-files',
      'diff-index',
      'diff-tree',
    ] as const) {
      const operands = command === 'diff-files' ? [] : ['HEAD'];
      const bare = direct([command, '--unpacked', ...operands]);
      expect(bare.error).toBeUndefined();
      expect(bare.signal).toBeNull();
      expect(bare.status, bare.stderr).toBe(0);
      expect(
        commandArguments(command, [['--unpacked'], ...operands.map((operand) => ({ operand }))]),
      ).toEqual([command, '--unpacked', ...operands]);
      const removed = direct([command, '--unpacked=HEAD', ...operands]);
      expect(removed.error).toBeUndefined();
      expect(removed.signal).toBeNull();
      expect(removed.status).toBe(128);
      expect(removed.stderr).toContain('--unpacked=<packfile> no longer supported');
      expect(() =>
        commandArguments(command, [
          ['--unpacked', 'HEAD'],
          ...operands.map((operand) => ({ operand })),
        ]),
      ).toThrow('this flag takes no value');
    }
  });

  it('matches all ordered output-format pairs and selected resetting triples', () => {
    const before242 = (flags: string[]) =>
      !gitAtLeast(2, 42) &&
      (flags.includes('--no-no-patch') || OUTPUT_FORMATS_SINCE_2_42.has(flags.join(' ')));
    const outputFlags = ['--name-only', '--name-status', '--check', '-s', '-p', '--no-no-patch'];
    for (const a of outputFlags) {
      for (const b of outputFlags) {
        if (!before242([a, b])) {
          compare('diff', [[a], [b]], [a, b]);
        }
      }
    }
    for (const flags of [
      ['--name-only', '-s', '--name-status'],
      ['-s', '--name-only', '-p'],
      ['--name-only', '--name-status', '-s'],
      ['--name-only', '--name-status', '-p'],
      ['-s', '--name-only', '--stat'],
      ['-s', '--name-only', '--binary'],
      ['-s', '--name-only', '--dirstat'],
      ['-s', '--name-only', '--cumulative'],
      ['-s', '--name-only', '--dirstat-by-file'],
    ]) {
      if (!before242(flags)) {
        compare(
          'diff',
          flags.map((f) => [f]),
          flags,
        );
      }
    }
  });
  it('matches traversal toggles and immediate, asymmetric cherry selection', () => {
    // Git 2.30 still refused --reverse and --children after --no-graph cleared --graph.
    const since236 = (flags: string[]) => flags.includes('--no-graph');
    for (const flags of [
      ['--graph', '--reverse'],
      ['--graph', '--reverse', '--reverse'],
      ['--graph', '--reverse', '--no-graph'],
      ['--walk-reflogs', '--reverse'],
      ['--graph', '--children'],
      ['--graph', '--no-graph', '--children'],
      ['--parents', '--children'],
      ['--walk-reflogs', '--ancestry-path'],
      ['--cherry-mark', '--cherry-pick'],
      ['--cherry-pick', '--cherry'],
      ['--cherry', '--cherry-pick'],
      ['--cherry', '--left-only'],
      ['--left-only', '--right-only'],
      ['--graph', '--show-linear-break'],
      ['--stdin', '--stdin'],
    ]) {
      if (gitAtLeast(2, 36) || !since236(flags)) {
        compare(
          'log',
          flags.map((f) => [f]),
          flags,
        );
      }
    }
    compare('log', [['--grep-reflog', 'initial']], ['--grep-reflog=initial']);
    compare(
      'log',
      [['--walk-reflogs'], ['--grep-reflog', 'initial']],
      ['--walk-reflogs', '--grep-reflog=initial'],
    );
  });
  it('retains the max-count-oldest transition rules instead of a final-state exclusion', () => {
    const options: [string, number][] = [
      ['--max-count', 1],
      ['--max-count', -1],
      ['--max-count-oldest', 1],
      ['--skip', 0],
      ['--skip', 1],
      ['-n', 1],
      ['-n', -1],
    ];
    for (const a of options) {
      for (const b of options) {
        // Git 2.55.0 parses this pair but crashes in oldest traversal (SIGSEGV).
        // It is not a parser rejection; keep it out of the acceptance/error oracle.
        if (a[0] === '--max-count-oldest' && b[0] === '-n' && b[1] === -1) {
          continue;
        }
        if (!maxCountOldest && (a[0] === '--max-count-oldest' || b[0] === '--max-count-oldest')) {
          continue;
        }
        const args = [a, b];
        const argv = args.flatMap(([flag, value]) =>
          flag === '-n' ? [flag, String(value)] : [`${flag}=${value}`],
        );
        compare('log', args, argv);
      }
    }
    if (maxCountOldest) {
      compare(
        'log',
        [
          ['--max-count-oldest', 1],
          ['--skip', 0],
          ['--max-count', 1],
        ],
        ['--max-count-oldest=1', '--skip=0', '--max-count=1'],
      );
    }
  });
  it('checks pickaxe and callback enums before later values can mask errors', () => {
    for (const [args, argv] of [
      [
        [
          ['-S', 'one'],
          ['-G', 'two'],
        ],
        ['-S', 'one', '-G', 'two'],
      ],
      [
        [['-G', 'one'], ['--pickaxe-regex']],
        ['-G', 'one', '--pickaxe-regex'],
      ],
      [
        [['-S', 'one'], ['--pickaxe-regex']],
        ['-S', 'one', '--pickaxe-regex'],
      ],
      [
        [
          ['-S', ''],
          ['-S', 'one'],
        ],
        ['-S', '', '-S', 'one'],
      ],
      [
        [
          ['--diff-algorithm', 'invalid'],
          ['--diff-algorithm', 'myers'],
        ],
        ['--diff-algorithm=invalid', '--diff-algorithm=myers'],
      ],
      [[['--word-diff', 'invalid']], ['--word-diff=invalid']],
      [[['--ignore-submodules', 'invalid']], ['--ignore-submodules=invalid']],
    ] as const) {
      // Git 2.30 accepted --pickaxe-regex with -G; the empty -S refusal arrived in 2.49.
      if (argv[0] === '-G' && argv.includes('--pickaxe-regex') && !gitAtLeast(2, 36)) {
        continue;
      }
      if ((argv as readonly string[]).includes('') && !emptyPickaxe) {
        continue;
      }
      compare('diff', args, [...argv]);
    }
  });
  it('resets combined-all-paths when a later merge-diff mode replaces it', () => {
    for (const flags of [
      ['--combined-all-paths'],
      ['-c', '--combined-all-paths'],
      ['--combined-all-paths', '--dd'],
      ['--dd', '--combined-all-paths'],
      ['-c', '--combined-all-paths', '--no-diff-merges'],
      ['--no-diff-merges', '--combined-all-paths'],
    ]) {
      for (const name of ['log', 'show', 'diff-tree'] as const) {
        // --dd arrived in Git 2.43; earlier releases refuse it as an unknown word.
        if (flags.includes('--dd') && !gitAtLeast(2, 43)) {
          continue;
        }
        // --no-diff-merges arrived between Git 2.26 and 2.30.
        if (flags.includes('--no-diff-merges') && !gitAtLeast(2, 30)) {
          continue;
        }
        // Git 2.30 show still read --combined-all-paths alone as a combined diff.
        if (name === 'show' && flags.length === 1 && !gitAtLeast(2, 36)) {
          continue;
        }
        compare(name, [...flags.map((f) => [f]), { operand: 'HEAD' }], [...flags, 'HEAD']);
      }
    }
  });
  // Git 2.30 log did not know --filter yet, so every case would be refused for another reason.
  it.skipIf(!gitAtLeast(2, 36))(
    'requires object enumeration for active filters and permits clearing the filter',
    () => {
      compare('log', [['--filter', 'blob:none']], ['--filter=blob:none']);
      compare(
        'log',
        [['--filter', 'blob:none'], ['--objects']],
        ['--filter=blob:none', '--objects'],
      );
      compare(
        'log',
        [['--filter', 'blob:none'], ['--no-filter']],
        ['--filter=blob:none', '--no-filter'],
      );
    },
  );
  it('executes each new command and preserves detached --default values', async () => {
    expect(
      (
        await strictCommand(repo, 'log', [
          ['--default', 'HEAD'],
          ['--format', '%s'],
        ])
      ).stdout,
    ).toBe('second\ninitial\n');
    expect((await strictCommand(repo, 'show', [['--no-patch'], ['--format', '%s']])).stdout).toBe(
      'second\n',
    );
    expect((await strictCommand(repo, 'diff', [])).exitCode).toBe(0);
    expect((await strictCommand(repo, 'diff-files', [])).exitCode).toBe(0);
    expect((await strictCommand(repo, 'diff-index', [{ operand: 'HEAD' }])).exitCode).toBe(0);
    expect((await strictCommand(repo, 'diff-tree', [{ operand: 'HEAD' }])).exitCode).toBe(0);
    expect(() => commandArguments('log', [['--max-count', 2147483648]])).toThrow(GitArgumentError);
    expect(() => commandArguments('log', [['--expand-tabs', -1]])).toThrow(GitArgumentError);
  });
  it('uses a separate no-index grammar and enforces its two required paths', async () => {
    expect(
      (
        await strictCommand(repo, 'diff --no-index', [
          { operand: 'tracked' },
          { operand: 'tracked' },
        ])
      ).exitCode,
    ).toBe(0);
    expect(() => commandArguments('diff --no-index', [{ operand: 'tracked' }])).toThrow(
      GitArgumentError,
    );
    expect(direct(['diff', '--no-index', 'tracked']).status).not.toBe(0);
    expect(() =>
      commandArguments('diff --no-index', [
        ['--graph'],
        { operand: 'tracked' },
        { operand: 'tracked' },
      ]),
    ).toThrow(GitArgumentError);
  });
  it.skipIf(!filenameConflict)(
    'preserves filename state across negation but clears it with an empty filename',
    async () => {
      // Commit file/message exclusivity exposes the underlying OPTION_FILENAME state.
      expect(() =>
        commandArguments('commit', [['--file', 'message'], ['--no-file'], ['--message', 'text']]),
      ).toThrow(GitArgumentError);
      expect(
        commandArguments('commit', [
          ['--file', 'message'],
          ['--file', ''],
          ['--message', 'text'],
        ]),
      ).toEqual(['commit', '--file=message', '--file=', '--message=text']);
      const message = join(root, 'message');
      await writeFile(message, 'message text');
      const actual = direct([
        'commit',
        '--dry-run',
        `--file=${message}`,
        '--no-file',
        '--message=text',
      ]);
      expect(actual.status).not.toBe(0);
      expect(actual.stderr).toContain('cannot be used together');
    },
  );
});
