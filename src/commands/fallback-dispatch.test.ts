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
import { commandArguments, commandUsesNativeABI } from './build.js';
import { commandSpecs } from './catalogue.js';
import type { GitCommandName } from './types.js';

// Git 2.46 rebuilt `git config` around subcommands: it refuses --no-get, accepts operands after
// --edit and dispatches `config get`; Git 2.45 added --comment. Earlier Git differs natively.
const configSubcommands = gitAtLeast(2, 46);
const configComment = gitAtLeast(2, 45);
describe('native fallback and first-word dispatch', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  const direct = (args: string[]) =>
    spawnSync('git', ['-C', repo.workdir, ...args], { env, encoding: 'utf8', timeout: 10000 });
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-fallback-'));
    env = {
      ...processEnv(),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_GLOBAL: join(root, 'global'),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
      GIT_EDITOR: 'true',
      GIT_PAGER: 'cat',
    };
    await writeFile(join(root, 'global'), '');
    repo = await tg.init(createContext({ home: root, inheritEnv: false, env }), join(root, 'repo'));
    await writeFile(join(repo.workdir, 'tracked'), 'one\n');
    await tg.add(repo, '.');
    await tg.commit(repo, { message: 'initial' });
    expect(direct(['config', 'test.value', 'one']).status).toBe(0);
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const compare = (
    command: GitCommandName,
    args: readonly unknown[],
    argv: string[],
    valid: boolean,
  ) => {
    const result = direct([command, ...argv]);
    const label = `${command} ${argv.join(' ')}: ${result.stderr}`;
    expect(result.error, label).toBeUndefined();
    expect(result.signal, label).toBe(null);
    expect(result.status === 0, label).toBe(valid);
    const build = () => commandArguments(command, args, true);
    if (valid) {
      expect(build()).toEqual([command, ...argv]);
    } else {
      expect(build, label).toThrow(GitArgumentError);
    }
  };
  it('forwards ABI through a synthetic registry route to an existing scalar parser', () => {
    // Mutate the runtime catalogue that command building reads.
    const spec = commandSpecs().config as unknown as { dispatch: Record<string, string> };
    const original = spec.dispatch;
    spec.dispatch = { ...original, abiFixture: 'shortlog' };
    try {
      const args = [{ operand: 'abiFixture' }, ['-w', '-4294967220']] as const;
      expect(commandUsesNativeABI('config', args)).toBe(true);
      expect(commandArguments('config', args, true, { longBits: 32, sizeTBits: 32 })).toEqual([
        'shortlog',
        '-w-4294967220',
      ]);
      expect(() => commandArguments('config', args, true, { longBits: 64, sizeTBits: 64 })).toThrow(
        GitArgumentError,
      );
    } finally {
      spec.dispatch = original;
    }
  });
  it('preserves implicit config actions and legacy selector arities', () => {
    compare('config', [{ operand: 'test.value' }], ['test.value'], true);
    compare('config', [], [], false);
    compare('config', [['--list']], ['--list'], true);
    compare('config', [['--list'], { operand: 'test.value' }], ['--list', 'test.value'], false);
    compare(
      'config',
      [['--get'], ['--get-all'], { operand: 'test.value' }],
      ['--get', '--get-all', 'test.value'],
      false,
    );
    compare(
      'config',
      [['--get'], ['--get'], { operand: 'test.value' }],
      ['--get', '--get', 'test.value'],
      true,
    );
    if (configSubcommands) {
      compare(
        'config',
        [['--no-get'], { operand: 'test.value' }],
        ['--no-get', 'test.value'],
        false,
      );
    }
    if (configSubcommands) {
      compare(
        'config',
        [['--edit'], { operand: 'ignored' }, { operand: 'tail' }],
        ['--edit', 'ignored', 'tail'],
        true,
      );
    }
    compare(
      'config',
      [['--name-only'], { operand: 'test.value' }],
      ['--name-only', 'test.value'],
      false,
    );
    compare(
      'config',
      [['--default', ''], ['--get-all'], { operand: 'test.value' }],
      ['--default=', '--get-all', 'test.value'],
      false,
    );
    compare(
      'config',
      [['--show-origin'], { operand: 'test.value' }, { operand: 'one' }],
      ['--show-origin', 'test.value', 'one'],
      false,
    );
    compare(
      'config',
      [['--get-color'], ['--type', 'color'], { operand: 'test.value' }],
      ['--get-color', '--type=color', 'test.value'],
      false,
    );
  });
  it.skipIf(!configComment)('checks legacy value patterns and write-only comments', () => {
    compare(
      'config',
      [['--fixed-value'], ['--get'], { operand: 'test.value' }],
      ['--fixed-value', '--get', 'test.value'],
      false,
    );
    compare(
      'config',
      [['--fixed-value'], ['--get'], { operand: 'test.value' }, { operand: 'one' }],
      ['--fixed-value', '--get', 'test.value', 'one'],
      true,
    );
    compare(
      'config',
      [['--comment', ''], ['--get'], { operand: 'test.value' }],
      ['--comment=', '--get', 'test.value'],
      false,
    );
    compare(
      'config',
      [['--comment', 'note'], { operand: 'test.value' }, { operand: 'one' }],
      ['--comment=note', 'test.value', 'one'],
      true,
    );
    compare(
      'config',
      [['--file', '-'], ['--add'], { operand: 'test.value' }, { operand: 'one' }],
      ['--file=-', '--add', 'test.value', 'one'],
      false,
    );
  });
  it.skipIf(!configSubcommands)(
    'dispatches modern config before applying any legacy callbacks',
    async () => {
      compare(
        'config',
        [{ operand: 'get' }, ['--all'], { operand: 'test.value' }],
        ['get', '--all', 'test.value'],
        true,
      );
      compare(
        'config',
        [{ operand: 'get' }, ['--all'], ['--default', 'one'], { operand: 'test.value' }],
        ['get', '--all', '--default=one', 'test.value'],
        false,
      );
      compare('config', [{ operand: 'edit' }, { operand: 'ignored' }], ['edit', 'ignored'], false);
      const result = await strictCommand(repo, 'config', [
        { operand: 'get' },
        ['--all'],
        { operand: 'test.value' },
      ]);
      expect(result.stdout.trim()).toBe('one');
      const bytes = await strictCommand(
        repo,
        'config',
        [{ operand: 'get' }, ['--all'], { operand: 'test.value' }],
        { stdout: 'bytes' },
      );
      expect(bytes.exitCode, bytes.stderr).toBe(0);
      expect(bytes.stdout).toBeInstanceOf(Uint8Array);
      expect(Buffer.from(bytes.stdout).toString()).toBe(result.stdout);

      // A preceding legacy option stops root dispatch even when the next word names a subcommand.
      expect(commandArguments('config', [['--get-regexp'], { operand: 'get' }], true)).toEqual([
        'config',
        '--get-regexp',
        'get',
      ]);
      // The word is then a key, and Git refuses a key without a section.
      expect(() => commandArguments('config', [['--get'], { operand: 'get' }], true)).toThrow(
        /key does not contain a section/,
      );
    },
  );
  it('keeps implicit stash paths distinct from explicit push and dispatches list', () => {
    compare('stash', [], [], true);
    compare('stash', [{ operand: 'tracked' }], ['tracked'], false);
    compare('stash', [['--'], { operand: 'tracked' }], ['--', 'tracked'], true);
    compare('stash', [{ operand: 'push' }, { operand: 'tracked' }], ['push', 'tracked'], true);
    compare('stash', [{ operand: 'list' }, ['--format', '%gd']], ['list', '--format=%gd'], true);
    // The delegated log parser would read this operand object as an option.
    expect(() =>
      commandArguments('stash', [{ operand: 'list' }, { operand: '--format=%gd' }], true),
    ).toThrow('Use an explicit ["--"] separator before an operand starting with a dash');
    compare(
      'stash',
      [['--patch'], ['--include-untracked']],
      ['--patch', '--include-untracked'],
      false,
    );
    compare(
      'stash',
      [{ operand: 'push' }, ['--patch'], ['--include-untracked']],
      ['push', '--patch', '--include-untracked'],
      false,
    );
  });
  it('uses reflog show as the fallback while preserving child-specific constraints', () => {
    compare('reflog', [['--format', '%gd'], { operand: 'HEAD' }], ['--format=%gd', 'HEAD'], true);
    compare('reflog', [{ operand: 'show' }, ['--format', '%gd']], ['show', '--format=%gd'], true);
    // Git 2.36 ignores extra `reflog exists` operands; earlier Git prints the usage.
    if (gitAtLeast(2, 36)) {
      compare(
        'reflog',
        [{ operand: 'exists' }, { operand: 'HEAD' }, { operand: 'extra' }],
        ['exists', 'HEAD', 'extra'],
        true,
      );
    }
    compare('reflog', [{ operand: 'exists' }], ['exists'], false);
    compare('reflog', [['--reverse']], ['--reverse'], false);
    compare('reflog', [{ operand: 'show' }, ['--reverse']], ['show', '--reverse'], false);
  });
});
