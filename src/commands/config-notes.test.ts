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
import { command } from '../strict/index.js';
import { commandArguments } from './build.js';

// The `git config` subcommands (get, set, unset, list, edit, ...) arrived in Git 2.46.
const configSubcommands = gitAtLeast(2, 46);
describe('config and notes command grammars', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-config-notes-'));
    env = {
      ...processEnv(),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(root, 'global'),
      GIT_EDITOR: 'true',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    await writeFile(join(root, 'global'), '');
    repo = await tg.init(createContext({ home: root, inheritEnv: false, env }), join(root, 'repo'));
    await tg.commit(repo, { message: 'initial', allowEmpty: true });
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

  it.skipIf(!configSubcommands)(
    'round-trips dash-prefixed config values after option parsing has stopped',
    async () => {
      expect(
        (await command(repo, 'config set', [{ operand: 'test.value' }, { operand: '--literal' }]))
          .exitCode,
      ).toBe(0);
      expect((await command(repo, 'config get', [{ operand: 'test.value' }])).stdout).toBe(
        '--literal\n',
      );
      expect(
        (await command(repo, 'config set', [{ operand: 'test.value' }, { operand: '--' }]))
          .exitCode,
      ).toBe(0);
      expect((await command(repo, 'config get', [{ operand: 'test.value' }])).stdout).toBe('--\n');
      expect(() => commandArguments('config get', [{ operand: 'test.value' }, ['--all']])).toThrow(
        GitArgumentError,
      );
      expect(() =>
        commandArguments('config set', [{ operand: 'test.value' }, ['--'], { operand: 'x' }]),
      ).toThrow(GitArgumentError);
      expect(
        (
          await command(repo, 'config rename-section', [
            { operand: 'test' },
            { operand: 'renamed' },
          ])
        ).exitCode,
      ).toBe(0);
      expect((await command(repo, 'config unset', [{ operand: 'renamed.value' }])).exitCode).toBe(
        0,
      );
      expect(
        (await command(repo, 'config set', [{ operand: 'renamed.value' }, { operand: '1' }]))
          .exitCode,
      ).toBe(0);
      expect(
        (await command(repo, 'config remove-section', [{ operand: 'renamed' }])).exitCode,
      ).toBe(0);
      expect((await command(repo, 'config list', [])).exitCode).toBe(0);
      expect((await command(repo, 'config edit', [])).exitCode).toBe(0);
    },
  );

  it.skipIf(!configSubcommands)(
    'matches config type transitions and filter restrictions against Git',
    () => {
      for (const flags of [
        ['--type=int', '--int'],
        ['--type=int', '--type=bool'],
        ['--type=int', '--no-type', '--type=bool'],
        ['--type=wrong', '--type=int'],
        ['--fixed-value'],
        ['--default=1', '--all'],
        ['--url=https://example.com', '--regexp'],
        ['--local', '--global'],
      ]) {
        const args = [
          ...flags.map((flag) =>
            flag.includes('=')
              ? [flag.slice(0, flag.indexOf('=')), flag.slice(flag.indexOf('=') + 1)]
              : [flag],
          ),
          { operand: 'test.value' },
        ];
        const actual = direct(['-c', 'test.value=1', 'config', 'get', ...flags, 'test.value']);
        if (actual.status === 0) {
          expect(commandArguments('config get', args)).toEqual([
            'config',
            'get',
            ...flags,
            'test.value',
          ]);
        } else {
          expect(() => commandArguments('config get', args), flags.join(' ')).toThrow(
            GitArgumentError,
          );
        }
      }
      expect(() =>
        commandArguments('config set', [
          ['--append'],
          ['--value', ''],
          { operand: 'test.value' },
          { operand: '1' },
        ]),
      ).toThrow(GitArgumentError);
      expect(direct(['config', 'set', '--append', '--value=', 'test.value', '1']).status).not.toBe(
        0,
      );
      expect(() => commandArguments('config edit', [['--file', '-']])).toThrow(GitArgumentError);
      expect(direct(['config', 'edit', '--file=-']).status).not.toBe(0);
    },
  );

  it('keeps parent notes options before subcommands and allows concatenated message sources', async () => {
    expect(
      commandArguments('notes add', [
        ['--ref', 'custom'],
        ['-m', 'one'],
        ['-m', 'two'],
      ]),
    ).toEqual(['notes', '--ref=custom', 'add', '-m', 'one', '-m', 'two']);
    expect(
      (
        await command(repo, 'notes add', [
          ['--ref', 'custom'],
          ['-m', 'one'],
          ['-m', 'two'],
        ])
      ).exitCode,
    ).toBe(0);
    expect((await command(repo, 'notes show', [['--ref', 'custom']])).stdout).toBe('one\n\ntwo\n');
    expect(
      (
        await command(repo, 'notes append', [
          ['--ref', 'custom'],
          ['-m', 'three'],
        ])
      ).exitCode,
    ).toBe(0);
    expect(
      (
        await command(repo, 'notes edit', [
          ['--ref', 'custom'],
          ['-m', 'replacement'],
        ])
      ).exitCode,
    ).toBe(0);
    expect((await command(repo, 'notes list', [['--ref', 'custom']])).exitCode).toBe(0);
    expect((await command(repo, 'notes', [['--ref', 'custom']])).exitCode).toBe(0);
    expect((await command(repo, 'notes get-ref', [['--ref', 'custom']])).stdout).toBe(
      'refs/notes/custom\n',
    );
    await tg.commit(repo, { message: 'second', allowEmpty: true });
    expect(
      (await command(repo, 'notes copy', [['--ref', 'custom'], { operand: 'HEAD~1' }])).exitCode,
    ).toBe(0);
    expect(
      (await command(repo, 'notes remove', [['--ref', 'custom'], { operand: 'HEAD' }])).exitCode,
    ).toBe(0);
    expect(
      (await command(repo, 'notes prune', [['--ref', 'custom'], ['--dry-run']])).exitCode,
    ).toBe(0);
    expect(
      (await command(repo, 'notes merge', [['--ref', 'merged'], { operand: 'custom' }])).exitCode,
    ).toBe(0);
    for (const flags of [
      ['--commit', '--abort'],
      ['--commit', '--strategy=ours'],
    ]) {
      const args = flags.map((flag) =>
        flag.includes('=')
          ? [flag.slice(0, flag.indexOf('=')), flag.slice(flag.indexOf('=') + 1)]
          : [flag],
      );
      expect(direct(['notes', 'merge', ...flags]).status).not.toBe(0);
      expect(() => commandArguments('notes merge', args)).toThrow(GitArgumentError);
    }
    expect(direct(['notes', 'copy', '--stdin', 'HEAD']).status).not.toBe(0);
    expect(() => commandArguments('notes copy', [['--stdin'], { operand: 'HEAD' }])).toThrow(
      GitArgumentError,
    );
  });

  it('treats every stash create argument as message text, including --help and --', async () => {
    await writeFile(join(repo.workdir, 'tracked'), 'initial\n');
    await tg.add(repo, 'tracked');
    await tg.commit(repo, { message: 'tracked' });
    await writeFile(join(repo.workdir, 'tracked'), 'changed\n');
    let words = ['--help', '--', 'message'];
    let created = await command(
      repo,
      'stash create',
      words.map((operand) => ({ operand })),
    );
    if (!gitAtLeast(2, 38)) {
      // Git before 2.38 (2.25 in the legacy job) runs a parent parser that handles help before
      // dispatching to create.
      expect(created.exitCode).toBe(129);
      const native = direct(['stash', 'create', ...words]);
      expect(native.status).toBe(129);
      expect(created.stdout).toBe(native.stdout);
      expect(created.stdout).toContain('usage: git stash');
      // A leading separator ends that parent pass and is kept as message text.
      words = ['--', '--help', 'message'];
      created = await command(
        repo,
        'stash create',
        words.map((operand) => ({ operand })),
      );
    }
    expect(created.exitCode).toBe(0);
    const message = direct(['show', '-s', '--format=%s', created.stdout.trim()]);
    expect(message.stdout).toContain(words.join(' '));
    expect(() => commandArguments('stash create', [['--']])).toThrow(GitArgumentError);
  });
});
