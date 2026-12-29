import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createContext, NodeExecAdapter, NodeFsAdapter } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { command } from '../strict/index.js';

const objectSnapshot = async (directory: string): Promise<Record<string, string>> => {
  const hashes: Record<string, string> = {};
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const relative = `${prefix}${entry.name}`;
      if (entry.isDirectory()) {
        await walk(join(dir, entry.name), `${relative}/`);
      } else {
        hashes[relative] = createHash('sha256')
          .update(await readFile(join(dir, entry.name)))
          .digest('hex');
      }
    }
  };
  await walk(directory, '');
  return hashes;
};

describe('index-pack sole full usage and pack verification controls', () => {
  let root: string;
  let repo: WorktreeRepo;
  let packFile: string;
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
    root = await mkdtemp(join(tmpdir(), 'type-git-index-pack-help-'));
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
      GIT_EDITOR: 'fixture-editor',
      GIT_PAGER: 'fixture-pager',
      GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z',
      GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z',
    };
    for (const args of [
      ['init', '-q'],
      ['config', 'user.name', 'Fixture'],
      ['config', 'user.email', 'fixture@example.invalid'],
      ['config', 'pack.writeReverseIndex', 'false'],
    ]) {
      expect(native(args).status).toBe(0);
    }
    await writeFile(join(root, 'file'), 'base\n');
    await writeFile(join(root, '--help'), 'base\n');
    expect(native(['add', '--', 'file', '--help']).status).toBe(0);
    expect(native(['commit', '-qm', 'base']).status).toBe(0);
    const full = native(['pack-objects', '--all', '.git/objects/pack/pack']);
    expect(full.status).toBe(0);
    expect(full.stdout.trim()).toMatch(/^[0-9a-f]{40}$/);
    packFile = join(root, `.git/objects/pack/pack-${full.stdout.trim()}.pack`);
    repo = await tg.openRepo(createContext({ home: root, inheritEnv: false, env }), root);
  }, 120_000);
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  }, 120_000);

  const compare = async (
    args: readonly unknown[],
    words: string[],
    input: string | Uint8Array = '',
    outside = false,
    outsideParent = tmpdir(),
  ) => {
    const snapshot = () =>
      Promise.all([
        readdir(root).then((entries) => entries.sort()),
        Promise.resolve(native(['show-ref']).stdout),
        objectSnapshot(join(root, '.git/objects')),
        ...['.git/index', 'file', '.git/HEAD', '.git/config'].map((path) =>
          readFile(join(root, path)),
        ),
      ]);
    const cwd = outside ? await mkdtemp(join(outsideParent, 'type-git-index-pack-outside-')) : root;
    const commandEnv = outside ? { ...env, GIT_CEILING_DIRECTORIES: dirname(cwd) } : env;
    const before = await snapshot();
    try {
      if (outside) {
        const discovery = spawnSync('git', ['-C', cwd, 'rev-parse', '--is-inside-work-tree'], {
          env: commandEnv,
          input: '',
          encoding: 'utf8',
          timeout: 30_000,
        });
        expect(discovery.error).toBeUndefined();
        expect(discovery.signal).toBeNull();
        expect(discovery.status).toBe(128);
        expect(discovery.stderr).toContain('not a git repository');
      }
      const expected = spawnSync('git', ['-C', cwd, 'index-pack', ...words], {
        env: commandEnv,
        input,
        encoding: 'utf8',
        timeout: 30_000,
      });
      expect(expected.error).toBeUndefined();
      expect(expected.signal).toBeNull();
      expect(await snapshot()).toEqual(before);
      const exec = new NodeExecAdapter();
      const spawn = exec.spawn.bind(exec);
      exec.spawn = (options) => spawn({ ...options, cwd });
      const git = outside
        ? {
            runtime: { exec, fs: new NodeFsAdapter() },
            home: root,
            inheritEnv: false,
            env: commandEnv,
          }
        : repo;
      const actual = await command(git, 'index-pack', args as never, { stdin: input });
      expect(await snapshot()).toEqual(before);
      expect(actual.exitCode).toBe(expected.status);
      expect(actual.stdout).toBe(expected.stdout);
      expect(actual.stderr).toBe(expected.stderr);
      return expected;
    } finally {
      if (outside) {
        await rm(cwd, { recursive: true, force: true });
      }
    }
  };
  it('preserves sole full usage status and streams inside and outside', async () => {
    for (const outside of [false, true]) {
      const result = await compare([['--help-all']], ['--help-all'], '', outside);
      if (!outside) {
        expect([0, 129]).toContain(result.status);
        expect(result.stdout + result.stderr).toContain('usage: git index-pack');
      }
    }
  });
  it('preserves actual pack verification without changing pack or index bytes', async () => {
    // Git 2.46 crashes (SIGSEGV) in index-pack --verify outside a repository.
    const outsides = gitAtLeast(2, 46) && !gitAtLeast(2, 47) ? [false] : [false, true];
    for (const outside of outsides) {
      for (const options of [[], [['--strict']], [['--threads', '1']], [['-v']]] as const) {
        const words = [
          '--verify',
          ...options.map((option) =>
            option.length === 2 ? `${option[0]}=${option[1]}` : option[0],
          ),
          packFile,
        ];
        const result = await compare(
          [['--verify'], ...options, { operand: packFile }],
          words,
          '',
          outside,
        );
        if (!outside) {
          expect(result.status).toBe(0);
        }
      }
    }
  });
  it('keeps outside controls outside when the temporary directory has a repository parent', async () => {
    const nested = await mkdtemp(join(root, 'nested-temp-'));
    try {
      const inherited = spawnSync('git', ['-C', nested, 'rev-parse', '--is-inside-work-tree'], {
        env,
        input: '',
        encoding: 'utf8',
        timeout: 30_000,
      });
      expect(inherited.error).toBeUndefined();
      expect(inherited.signal).toBeNull();
      expect(inherited.status).toBe(0);
      expect(inherited.stdout.trim()).toBe('true');
      await compare([['--help-all']], ['--help-all'], '', true, nested);
      await compare([['-h']], ['-h'], '', true, nested);
    } finally {
      await rm(nested, { recursive: true, force: true });
    }
  });
  it('retains missing pack input validation', async () => {
    await expect(command(repo, 'index-pack', [] as never)).rejects.toBeInstanceOf(GitArgumentError);
    await expect(command(repo, 'index-pack', [['--verify']] as never)).rejects.toBeInstanceOf(
      GitArgumentError,
    );
  });
});
