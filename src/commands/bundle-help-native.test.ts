import { type SpawnSyncReturns, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { command as strictCommand } from '../strict/index.js';

const unknownOption: RegExp = /unknown option/;

for (const subcommand of ['create', 'verify', 'list-heads', 'unbundle'] as const) {
  const command = `bundle ${subcommand}` as const;
  describe(`native ${command} stopped option parser`, () => {
    let root: string;
    let repo: WorktreeRepo;
    let env: Record<string, string>;
    /**
     * Run native Git. A signal is accepted only where a caller names the one a native
     * build is known to raise; any other signal still fails the control.
     */
    const native = (words: string[], allowedSignal?: NodeJS.Signals): SpawnSyncReturns<string> => {
      const result = spawnSync('git', ['-C', repo.workdir, 'bundle', subcommand, ...words], {
        env,
        input: '',
        encoding: 'utf8',
        timeout: 30_000,
      });
      expect(result.error).toBeUndefined();
      if (result.signal !== null) {
        expect(result.signal).toBe(allowedSignal);
      }
      return result;
    };
    /** Detect a bundle output or repository write during help and parser-stop controls. */
    const snapshot = async (): Promise<Record<string, string>> => {
      const files: Record<string, string> = {};
      /** Hash the entire isolated fixture independently of filesystem traversal order. */
      const walk = async (dir: string): Promise<void> => {
        for (const entry of await readdir(dir, { withFileTypes: true })) {
          const path = join(dir, entry.name);
          if (entry.isDirectory()) {
            await walk(path);
          } else if (entry.isFile()) {
            files[relative(root, path)] = createHash('sha256')
              .update(await readFile(path))
              .digest('hex');
          }
        }
      };
      await walk(root);
      return files;
    };
    const parity = async (
      args: readonly unknown[],
      words: string[],
      allowedSignal?: NodeJS.Signals,
    ): Promise<void> => {
      const expected = native(words, allowedSignal);
      const actual = await strictCommand(repo, command, args as never, { stdin: '' });
      expect(actual.exitCode).toBe(expected.status ?? -1);
      expect(actual.signal ?? null).toBe(expected.signal);
      expect(actual.stdout).toBe(expected.stdout);
      if (expected.signal === null) {
        expect(actual.stderr).toBe(expected.stderr);
      } else {
        // An abort report can carry process ids and addresses; compare Git's own first line.
        expect(actual.stderr.split('\n')[0]).toBe(expected.stderr.split('\n')[0]);
      }
    };
    beforeAll(async () => {
      root = await mkdtemp(join(tmpdir(), `type-git-bundle-${subcommand}-help-`));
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
        GIT_CONFIG_GLOBAL: join(root, 'none'),
        LC_ALL: 'C',
      };
      repo = await tg.init(createContext({ inheritEnv: false, env }), join(root, 'repo'));
    });
    afterAll(async () => {
      await rm(root, { recursive: true, force: true });
    });
    it('matches reached help and completion while retaining native exit status and output', async () => {
      const before = await snapshot();
      for (const help of ['-h', '--help', '--help-all']) {
        await parity([[help], ['--type-git-ignored-tail']], [help, '--type-git-ignored-tail']);
        await parity([[help], { operand: 'missing.bundle' }], [help, 'missing.bundle']);
        expect(native(['--type-git-unknown-prefix', help]).stderr).toMatch(unknownOption);
        await expect(
          strictCommand(repo, command, [['--type-git-unknown-prefix'], [help]] as never),
        ).rejects.toBeInstanceOf(GitArgumentError);
        if (subcommand === 'create') {
          await parity([[help], ['--version', 'invalid']], [help, '--version=invalid']);
          await parity([['--version', 4], [help]], ['--version=4', help]);
          expect(native(['--version=invalid', help]).status).not.toBe(0);
          await expect(
            strictCommand(repo, command, [['--version', 'invalid'], [help]] as never),
          ).rejects.toBeInstanceOf(GitArgumentError);
        }
      }
      for (const helper of ['--git-completion-helper', '--git-completion-helper-all']) {
        const expected = native([helper]);
        if (unknownOption.test(expected.stderr)) {
          // Older selected Git can lack a helper spelling; retain that native error.
          expect(expected.status).not.toBe(0);
        } else {
          expect(expected.status).toBe(0);
        }
        await parity([[helper]], [helper]);
        expect(native([helper, '-h']).stderr).toMatch(unknownOption);
        await expect(
          strictCommand(repo, command, [[helper], ['-h']] as never),
        ).rejects.toBeInstanceOf(GitArgumentError);
        await parity([['-h'], [helper]], ['-h', helper]);
      }
      expect(await snapshot()).toEqual(before);
    });
    it('retains file and separator boundaries rather than treating later words as options', async () => {
      const before = await snapshot();
      // Native `bundle create <file> -h` hands `-h` to the revision parser after the file
      // operand. Linux builds report "unrecognized argument: -h" (exit 1); Git 2.56.1 on
      // macOS aborts on that path (SIGABRT). Either way type-git must pass the literal
      // operand through unchanged and reproduce the native result.
      await parity(
        [{ operand: 'missing.bundle' }, { operand: '-h' }],
        ['missing.bundle', '-h'],
        subcommand === 'create' ? 'SIGABRT' : undefined,
      );
      await expect(
        strictCommand(repo, command, [{ operand: 'missing.bundle' }, ['-h']] as never),
      ).rejects.toBeInstanceOf(GitArgumentError);
      await parity(
        [['--'], { operand: 'missing.bundle' }, { operand: '-h' }],
        ['--', 'missing.bundle', '-h'],
        subcommand === 'create' ? 'SIGABRT' : undefined,
      );
      expect(await snapshot()).toEqual(before);
    });
  });
}
