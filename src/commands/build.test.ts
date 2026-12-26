import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { processEnv } from '../../test/support/env.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createContext } from '../adapters/node/index.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { command } from '../strict/index.js';
import { commandArguments } from './build.js';
import { COMMAND_SPECS } from './generated.js';
import type { GitCommandName } from './types.js';

describe('typed command arguments', () => {
  it('preserves option order, aliases, repetition, empty values and operands', () => {
    expect(
      commandArguments('lfs checkout', [['--ours'], ['--ours', false], { operand: 'file' }]),
    ).toEqual(['lfs', 'checkout', '--ours', '--ours=false', 'file']);
    expect(
      commandArguments('lfs migrate info', [
        ['-I', ''],
        ['--include', '*.bin'],
        ['--include-ref', 'main'],
        ['--include-ref', 'topic'],
      ]),
    ).toEqual([
      'lfs',
      'migrate',
      'info',
      '-I',
      '',
      '--include=*.bin',
      '--include-ref=main',
      '--include-ref=topic',
    ]);
    expect(commandArguments('lfs track', [['--'], { operand: '--file' }])).toEqual([
      'lfs',
      'track',
      '--',
      '--file',
    ]);
  });

  it('checks unknown commands/options and value shapes for JavaScript callers', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'not-a-command']) {
      expect(() => commandArguments(name as GitCommandName, [])).toThrow(GitArgumentError);
    }
    for (const args of [
      [['--unknown']],
      [['--file']],
      [['--file', 1]],
      [null],
      [['--', 'extra']],
      [{ operand: '--check' }],
      [['--'], ['--check']],
      [['--file', 'a\0b']],
    ]) {
      expect(() => commandArguments('lfs pointer', args)).toThrow(GitArgumentError);
    }
    expect(() => commandArguments('lfs locks', [['--limit', 1.5]])).toThrow(GitArgumentError);
    expect(commandArguments('lfs pointer', [['--file', 'file'], ['--no-extensions']])).toEqual([
      'lfs',
      'pointer',
      '--file=file',
      '--no-extensions',
    ]);
    expect(() => commandArguments('lfs pointer', [['--file', 'one', 'two']])).toThrow(
      '--file accepts at most one value',
    );
    expect(() => commandArguments('lfs pointer', [['--unknown', 'one', 'two']])).toThrow(
      'unknown option --unknown',
    );
  });

  it('rejects NUL operands for every generated scope before command semantics', () => {
    for (const name of Object.keys(COMMAND_SPECS) as GitCommandName[]) {
      expect(() => commandArguments(name, [{ operand: 'a\0b' }], true), name).toThrow(
        'Expected a string operand without NUL',
      );
    }
    expect(() => commandArguments('log', [['-h'], { operand: 'a\0b' }], true)).toThrow(
      'Expected a string operand without NUL',
    );
  });

  it('preserves NUL in stdin data rather than treating it as an argv string', async () => {
    const input = 'a\0b';
    const native = spawnSync('git', ['hash-object', '--stdin'], { input, encoding: 'utf8' });
    expect(native.error).toBeUndefined();
    expect(native.status).toBe(0);
    const actual = await command(createContext(), 'hash-object', [['--stdin']], {
      stdin: input,
    });
    expect(actual.exitCode).toBe(0);
    expect(actual.stdout).toBe(native.stdout);
  });

  it('checks effective values and supports help before semantic validation', () => {
    expect(() => commandArguments('lfs checkout', [['--ours'], ['--to', 'out']])).toThrow(
      'exactly one',
    );
    expect(() =>
      commandArguments('lfs checkout', [
        ['--ours'],
        ['--theirs'],
        ['--to', 'out'],
        { operand: 'file' },
      ]),
    ).toThrow('stage');
    expect(commandArguments('lfs checkout', [['--ours'], ['--theirs'], ['--help']])).toContain(
      '--help',
    );
    expect(() => commandArguments('lfs checkout', [['--ours'], ['--help', false]])).toThrow(
      'destination',
    );
    expect(() => commandArguments('lfs install', [['--force'], ['--manual']], true)).toThrow(
      'Hook installation',
    );
    expect(
      commandArguments('lfs install', [['--force'], ['--manual'], ['--skip-repo']], true),
    ).toContain('--skip-repo');
  });
});

describe('typed commands against Git LFS', () => {
  let root: string;
  let git: GitContext;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-cli-'));
    env = {
      ...processEnv(),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(root, 'config'),
      GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    await writeFile(join(root, 'config'), '');
    git = createContext({ home: root, inheritEnv: false, env });
    repo = await tg.init(git, join(root, 'repo'));
    await tg.commit(repo, { message: 'initial', allowEmpty: true });
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const helpScopes = (Object.keys(COMMAND_SPECS) as GitCommandName[]).filter(
    (name) => name.startsWith('lfs') && Object.hasOwn(COMMAND_SPECS[name].options, '--help'),
  );
  it.each(helpScopes)('matches independent help output for %s', async (name) => {
    const started = performance.now();
    const direct = spawnSync('git', ['-C', repo.workdir, ...name.split(' '), '--help'], {
      env,
      encoding: 'utf8',
      // The native Windows LFS help oracle exceeded 10s in CI.
      // Each comparison has its own 30s deadline; other oracle limits stay unchanged.
      timeout: process.platform === 'win32' ? 20000 : 10000,
    });
    if (process.platform === 'win32') {
      console.info(
        'Native LFS help timing',
        JSON.stringify({
          command: name,
          elapsedMs: Math.round(performance.now() - started),
          status: direct.status,
          signal: direct.signal,
        }),
      );
    }
    expect(direct.error, name).toBeUndefined();
    const actual = await command(repo, name, [['--help']]);
    expect(actual.exitCode, name).toBe(direct.status);
    expect(actual.stdout, name).toBe(direct.stdout);
  }, 30000);

  it('matches native hash-object for every finite combination of its independent constraints', async () => {
    const file = join(root, 'hash-input');
    await writeFile(file, 'hello');
    for (const stdinCount of [0, 1, 2]) {
      for (const stdinPaths of [false, true]) {
        for (const noFilters of [false, true]) {
          for (const path of [undefined, '', 'file']) {
            for (const files of [false, true]) {
              const args: unknown[] = Array.from({ length: stdinCount }, () => ['--stdin']);
              const argv = Array.from({ length: stdinCount }, () => '--stdin');
              if (stdinPaths) {
                args.push(['--stdin-paths']);
                argv.push('--stdin-paths');
              }
              if (noFilters) {
                args.push(['--no-filters']);
                argv.push('--no-filters');
              }
              if (path !== undefined) {
                args.push(['--path', path]);
                argv.push(`--path=${path}`);
              }
              if (files) {
                args.push({ operand: file });
                argv.push(file);
              }
              const direct = spawnSync('git', ['-C', repo.workdir, 'hash-object', ...argv], {
                env,
                input: '',
                encoding: 'utf8',
                timeout: 10000,
              });
              expect(direct.error, JSON.stringify(args)).toBeUndefined();
              if (direct.status === 0) {
                expect(commandArguments('hash-object', args)).toEqual(['hash-object', ...argv]);
              } else {
                expect(() => commandArguments('hash-object', args), JSON.stringify(args)).toThrow(
                  GitArgumentError,
                );
              }
            }
          }
        }
      }
    }
    for (const args of [
      [['--stdin'], ['--no-stdin'], ['--stdin']],
      [['--no-filters'], ['--filters'], ['--path', 'file']],
      [['--no-filters'], ['--no-no-filters'], ['--path', 'file']],
      [['--path', 'file'], ['--no-path'], ['--no-filters']],
    ]) {
      const argv = commandArguments('hash-object', args);
      const direct = spawnSync('git', ['-C', repo.workdir, ...argv], {
        env,
        input: 'hello',
        encoding: 'utf8',
      });
      expect(direct.status, JSON.stringify(args)).toBe(0);
    }
    const actual = await command(git, 'hash-object', [['--stdin']], { stdin: 'hello' });
    expect(actual.stdout.trim()).toBe('b6fc4c620b67d95f953a5c1c1230aaab5db5a1b0');
  });

  it('preserves remote parent options and checks modes against an isolated repository', async () => {
    const name = 'remote add';
    const target = [{ operand: 'origin' }, { operand: '.' }];
    const invalid = [
      [['--mirror', 'push'], ['--track', ''], ...target],
      [['--mirror', 'push'], ['--master', 'main'], ...target],
      [['--mirror', 'invalid'], ...target],
      [{ operand: 'origin' }],
    ];
    for (const args of invalid) {
      const argv = args.flatMap((arg) =>
        Array.isArray(arg) ? (arg.length === 1 ? arg : [`${arg[0]}=${arg[1]}`]) : [arg.operand],
      );
      const direct = spawnSync('git', ['-C', repo.workdir, 'remote', 'add', ...argv], {
        env,
        encoding: 'utf8',
      });
      expect(direct.status).not.toBe(0);
      expect(() => commandArguments(name, args)).toThrow(GitArgumentError);
    }
    expect(
      commandArguments('remote show', [['-v'], ['-n'], ['--verbose'], { operand: 'origin' }]),
    ).toEqual(['remote', '-v', '--verbose', 'show', '-n', 'origin']);
    expect((await command(repo, 'remote add', target)).exitCode).toBe(0);
    const actual = await command(repo, 'remote show', [['-v'], ['-n'], { operand: 'origin' }]);
    const direct = spawnSync('git', ['-C', repo.workdir, 'remote', '-v', 'show', '-n', 'origin'], {
      env,
      encoding: 'utf8',
    });
    expect(actual.stdout).toBe(direct.stdout);
    expect(
      (await command(repo, 'remote set-url', [{ operand: 'origin' }, { operand: '..' }])).exitCode,
    ).toBe(0);
    expect((await command(repo, 'remote get-url', [{ operand: 'origin' }])).stdout.trim()).toBe(
      '..',
    );
    expect((await command(repo, 'remote remove', [{ operand: 'origin' }])).exitCode).toBe(0);
  });

  it('checks basic command combinations and honors flags that Git ignores in interactive mode', () => {
    const cases: [GitCommandName, unknown[], string[]][] = [
      ['add', [['--all'], ['--update']], ['--all', '--update']],
      ['add', [['--ignore-missing']], ['--ignore-missing']],
      ['add', [['--chmod', 'invalid']], ['--chmod=invalid']],
      ['add', [['--dry-run'], ['--interactive']], ['--dry-run', '--interactive']],
      ['add', [['--no-auto-advance']], ['--no-auto-advance']],
      ['mv', [{ operand: 'old' }], ['old']],
      ['clean', [['--dry-run'], ['-x'], ['-X']], ['--dry-run', '-x', '-X']],
      [
        'init',
        [['--bare'], ['--separate-git-dir', 'other']],
        ['--bare', '--separate-git-dir=other'],
      ],
    ];
    for (const [name, args, argv] of cases) {
      expect(() => commandArguments(name, args), name).toThrow(GitArgumentError);
      // Git 2.32 refuses --dry-run with --interactive; older Git starts the interactive add.
      if (!gitAtLeast(2, 32) && name === 'add' && argv.includes('--interactive')) {
        continue;
      }
      const direct = spawnSync('git', ['-C', repo.workdir, name, ...argv], {
        env,
        input: '',
        encoding: 'utf8',
        timeout: 10000,
      });
      expect(direct.error).toBeUndefined();
      expect(direct.status, name).not.toBe(0);
    }
    for (const args of [
      [['--all'], ['--ignore-removal'], ['--update']],
      [['--unified', -1]],
      [['--interactive'], ['--chmod', 'ignored']],
    ]) {
      // Git before 2.37 refuses --chmod with --interactive (exit 128) instead of ignoring it.
      if (!gitAtLeast(2, 37) && args.some((arg) => arg[0] === '--interactive')) {
        continue;
      }
      // `git add -U<n>` (honoured by the interactive patch modes) arrived in Git 2.51.
      if (!gitAtLeast(2, 51) && args.some((arg) => arg[0] === '--unified')) {
        continue;
      }
      const argv = commandArguments('add', args);
      const direct = spawnSync('git', ['-C', repo.workdir, ...argv], {
        env,
        input: 'q\n',
        encoding: 'utf8',
        timeout: 10000,
      });
      expect(direct.status, JSON.stringify(args)).toBe(0);
    }
  });

  it('writes stdin and exposes predictable pointer results through global and repository clients', async () => {
    const file = join(root, 'file.bin');
    await writeFile(file, 'hello');
    // Git LFS before 3.8 always produces plain pointers and has no --no-extensions flag.
    const help = spawnSync('git', ['lfs', 'pointer', '-h'], { env, encoding: 'utf8' });
    expect(help.error).toBeUndefined();
    expect(help.status).toBe(0);
    const pointer = help.stdout.includes('--no-extensions')
      ? await command(git, 'lfs pointer', [['--file', file], ['--no-extensions']])
      : await command(git, 'lfs pointer', [['--file', file]]);
    expect(pointer.exitCode, pointer.stderr).toBe(0);
    expect(pointer.stdout).toContain('version https://git-lfs.github.com/spec/v1');
    const checked = await command(repo, 'lfs pointer', [['--check'], ['--stdin']], {
      stdin: pointer.stdout,
    });
    expect(checked.exitCode).toBe(0);
    const invalid = await command(repo, 'lfs pointer', [['--check'], ['--stdin']], {
      stdin: 'invalid pointer',
    });
    expect(invalid.exitCode).toBe(1);
    const bare = await tg.init(git, join(root, 'bare'), { bare: true });
    expect((await command(bare, 'lfs version', [])).stdout).toContain('git-lfs/');
  });

  it('allows ignored strict flags outside checking mode and effective false flags', async () => {
    const file = join(root, 'file.bin');
    await writeFile(file, 'hello');
    expect(
      (await command(git, 'lfs pointer', [['--file', file], ['--strict'], ['--no-strict']]))
        .exitCode,
    ).toBe(0);
    expect((await command(repo, 'lfs checkout', [['--ours'], ['--ours', false]])).exitCode).toBe(0);
    await expect(command(repo, 'lfs checkout', [['--ours']] as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });
});
