import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { command as strictCommand } from '../strict/index.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

// Releases (observed on every Git from 2.43 to 2.55) whose native parser these comparisons need:
// --max-count-oldest (2.55), the empty-pickaxe refusal (2.49), and a --file= that survives
// --no-file as a conflicting commit message source (2.52; earlier --no-file dropped it).
const maxCountOldest = gitAtLeast(2, 55);
const emptyPickaxe = gitAtLeast(2, 49);
const filenameConflict = gitAtLeast(2, 52);
describe('revision and diff parser constraints', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: NodeJS.ProcessEnv;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-revision-diff-'));
    env = {
      ...process.env,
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

  // Releases (observed from Git 2.26 on) whose native parser the next comparisons need.
  it.skipIf(!gitAtLeast(2, 42))(
    'matches all ordered output-format pairs and selected resetting triples',
    () => {
      const outputFlags = ['--name-only', '--name-status', '--check', '-s', '-p', '--no-no-patch'];
      for (const a of outputFlags) {
        for (const b of outputFlags) {
          compare('diff', [[a], [b]], [a, b]);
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
        compare(
          'diff',
          flags.map((f) => [f]),
          flags,
        );
      }
    },
  );
  it.skipIf(!gitAtLeast(2, 36))(
    'matches traversal toggles and immediate, asymmetric cherry selection',
    () => {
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
        compare(
          'log',
          flags.map((f) => [f]),
          flags,
        );
      }
      compare('log', [['--grep-reflog', 'initial']], ['--grep-reflog=initial']);
      compare(
        'log',
        [['--walk-reflogs'], ['--grep-reflog', 'initial']],
        ['--walk-reflogs', '--grep-reflog=initial'],
      );
    },
  );
  it.skipIf(!maxCountOldest)(
    'retains the max-count-oldest transition rules instead of a final-state exclusion',
    () => {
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
          const args = [a, b];
          const argv = args.flatMap(([flag, value]) =>
            flag === '-n' ? [flag, String(value)] : [`${flag}=${value}`],
          );
          compare('log', args, argv);
        }
      }
      compare(
        'log',
        [
          ['--max-count-oldest', 1],
          ['--skip', 0],
          ['--max-count', 1],
        ],
        ['--max-count-oldest=1', '--skip=0', '--max-count=1'],
      );
    },
  );
  it.skipIf(!emptyPickaxe)(
    'checks pickaxe and callback enums before later values can mask errors',
    () => {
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
        compare('diff', args, [...argv]);
      }
    },
  );
  it.skipIf(!gitAtLeast(2, 43))(
    'resets combined-all-paths when a later merge-diff mode replaces it',
    () => {
      for (const flags of [
        ['--combined-all-paths'],
        ['-c', '--combined-all-paths'],
        ['--combined-all-paths', '--dd'],
        ['--dd', '--combined-all-paths'],
        ['-c', '--combined-all-paths', '--no-diff-merges'],
        ['--no-diff-merges', '--combined-all-paths'],
      ]) {
        for (const name of ['log', 'show', 'diff-tree'] as const) {
          compare(name, [...flags.map((f) => [f]), { operand: 'HEAD' }], [...flags, 'HEAD']);
        }
      }
    },
  );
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
