import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { command as strictCommand } from '../strict/index.js';

describe('selected repack native help timing', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  const native = (args: string[]) => {
    const result = spawnSync('git', ['-C', root, ...args], {
      env,
      input: '',
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    return result;
  };
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-repack-help-'));
    env = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] =>
            entry[1] !== undefined && !entry[0].toUpperCase().startsWith('GIT_'),
        ),
      ),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      LC_ALL: 'C',
      GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z',
      GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z',
    };
    for (const args of [
      ['init', '-q'],
      ['config', 'user.name', 'Fixture'],
      ['config', 'user.email', 'fixture@example.invalid'],
    ]) {
      expect(native(args).status).toBe(0);
    }
    await writeFile(join(root, 'file'), 'base\n');
    await writeFile(join(root, '--help'), 'base\n');
    expect(native(['add', '--', 'file', '--help']).status).toBe(0);
    expect(native(['commit', '-qm', 'base']).status).toBe(0);
    repo = await tg.openRepo(createContext({ home: root, inheritEnv: false, env }), root);
  }, 120_000);
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  }, 120_000);

  const controls = [['repack', '--quiet']] as const;
  type Command = (typeof controls)[number][0];
  const compare = async (
    command: Command,
    args: readonly (readonly string[])[],
    words: string[],
  ) => {
    const expected = native([command, ...words]);
    const actual = await strictCommand(repo, command, args as never);
    expect(actual.exitCode).toBe(expected.status);
    expect(actual.stdout).toBe(expected.stdout);
    expect(actual.stderr).toBe(expected.stderr);
    return expected;
  };
  for (const [command, option] of controls) {
    it(`${command}: recognizes short and full internal help`, async () => {
      for (const flag of ['-h', '--help-all']) {
        const expected = await compare(command, [[flag]], [flag]);
        expect([0, 129]).toContain(expected.status);
        expect(expected.stdout + expected.stderr).toContain('usage:');
      }
    });
    it(`${command}: internal help after an option skips later completion checks`, async () => {
      for (const flag of ['-h', '--help', '--help-all']) {
        const expected = await compare(
          command,
          [[option], [flag], ['--git-completion-helper']],
          [option, flag, '--git-completion-helper'],
        );
        expect([0, 129]).toContain(expected.status);
        expect(expected.stdout + expected.stderr).toContain('usage:');
      }
    });
    it(`${command}: sole completion preserves actual native output or legacy error`, async () => {
      for (const flag of ['--git-completion-helper', '--git-completion-helper-all']) {
        const result = await compare(command, [[flag]], [flag]);
        if (flag === '--git-completion-helper-all' && result.status !== 0) {
          expect(result.status).toBe(129);
          expect(result.stderr).toContain('unknown option');
        } else {
          expect(result.status).toBe(0);
          expect(result.stdout.length).toBeGreaterThan(0);
        }
      }
    });
    it(`${command}: reached multiword completion rejects, earlier help exits`, async () => {
      for (const flag of ['--git-completion-helper', '--git-completion-helper-all']) {
        for (const args of [
          [[flag], ['--help-all']],
          [[option], [flag]],
        ]) {
          const expected = native([command, ...args.map((a) => a[0]!)]);
          expect(expected.status).toBe(129);
          expect(expected.stderr).toContain('unknown option');
          const actual = strictCommand(repo, command, args as never);
          await expect(actual).rejects.toBeInstanceOf(GitArgumentError);
          await expect(actual).rejects.toMatchObject({
            message: expect.stringContaining(`cli.${command}.${flag.slice(6)}-one-word`),
          });
        }
        await compare(command, [['--help-all'], [flag]], ['--help-all', flag]);
      }
    });
  }
  it('preserves selected native max-pack-size callback timing around help', async () => {
    for (const help of ['-h', '--help-all']) {
      const nativeBefore = native(['repack', '--max-pack-size=invalid', help]);
      const text = nativeBefore.stdout + nativeBefore.stderr;
      if (
        [0, 129].includes(nativeBefore.status!) &&
        text.startsWith('usage:') &&
        !/^(?:error|fatal):/m.test(nativeBefore.stderr)
      ) {
        await compare(
          'repack',
          [['--max-pack-size', 'invalid'], [help]],
          ['--max-pack-size=invalid', help],
        );
      } else {
        expect(nativeBefore.status).toBe(129);
        expect(nativeBefore.stderr).toContain('max-pack-size');
        expect(nativeBefore.stderr).toContain('integer');
        await expect(
          strictCommand(repo, 'repack', [['--max-pack-size', 'invalid'], [help]] as never),
        ).rejects.toMatchObject({ message: expect.stringContaining('--max-pack-size') });
      }
      const after = await compare(
        'repack',
        [[help], ['--max-pack-size', 'invalid']],
        [help, '--max-pack-size=invalid'],
      );
      expect([0, 129]).toContain(after.status);
      expect(after.stdout + after.stderr).toContain('usage:');
    }
  });
});
