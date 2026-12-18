/**
 * Repository config calls can select one configuration file (`--local`, `--worktree`, `--global`,
 * `--system`, `--file`) or, for reads, a blob (`--blob`). Checked against real Git with an isolated
 * global file.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { createGit } from '../impl/git-impl.js';
import { add } from './add.js';
import { commit } from './commit.js';
import {
  configAdd,
  configGet,
  configGetAll,
  configGetRaw,
  configList,
  configRemoveSection,
  configRenameSection,
  configSet,
  configSetRaw,
  configUnset,
  configUnsetRaw,
} from './config.js';

describe('config location', () => {
  let tempDir: string;
  let globalFile: string;
  let repo: WorktreeRepo;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-config-location-'));
    // GIT_CONFIG_GLOBAL needs Git 2.32; HOME also isolates the legacy Git 2.25 job.
    globalFile = join(tempDir, '.gitconfig');
    await writeFile(globalFile, '[user]\n\tname = Global User\n[core]\n\tpager = global-pager\n');
    const git = await createGit({
      adapters: createNodeAdapters(),
      env: {
        HOME: tempDir,
        XDG_CONFIG_HOME: join(tempDir, 'xdg'),
        GIT_CONFIG_GLOBAL: globalFile,
        GIT_CONFIG_NOSYSTEM: '1',
      },
      useLegacyVersion: process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true',
    });
    repo = await git.init(join(tempDir, 'repo'), { initialBranch: 'main' });
    await repo.raw(['config', 'user.name', 'Local User']);
    await repo.raw(['config', 'user.email', 'local@example.com']);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('reads the merged value by default and one file with location', async () => {
    expect(await configGetRaw(repo, 'user.name')).toBe('Local User');
    expect(await configGetRaw(repo, 'user.name', { location: 'global' })).toBe('Global User');
    expect(await configGetRaw(repo, 'user.name', { location: 'local' })).toBe('Local User');
    expect(await configGetRaw(repo, 'core.pager', { location: 'local' })).toBeUndefined();
    expect(await configGetRaw(repo, 'user.name', { all: true, location: 'global' })).toEqual([
      'Global User',
    ]);
    expect(await configGet(repo, 'core.pager', { location: 'global' })).toBe('global-pager');
    expect(await configGetAll(repo, 'core.pager', { location: 'local' })).toEqual([]);

    const globalKeys = (await configList(repo, { location: 'global' })).map((entry) => entry.key);
    expect(globalKeys).toEqual(['user.name', 'core.pager']);
    const localKeys = (await configList(repo, { location: 'local' })).map((entry) => entry.key);
    expect(localKeys).toContain('user.email');
    expect(localKeys).not.toContain('core.pager');
  });

  it('writes the selected file', async () => {
    await configSetRaw(repo, 'alias.st', 'status', { location: 'global' });
    expect(await readFile(globalFile, 'utf8')).toContain('st = status');
    expect(await configGetRaw(repo, 'alias.st', { location: 'local' })).toBeUndefined();

    await configSet(repo, 'core.pager', 'less', { location: 'global' });
    await configAdd(repo, 'core.pager', 'more', { location: 'global' });
    expect(await configGetAll(repo, 'core.pager', { location: 'global' })).toEqual([
      'less',
      'more',
    ]);
    await configUnsetRaw(repo, 'alias.st', { location: 'global' });
    expect(await configGetRaw(repo, 'alias.st')).toBeUndefined();

    await configSet(repo, 'user.name', 'Changed', { location: 'local' });
    await configUnset(repo, 'user.name', { location: 'global' });
    expect(await configGetRaw(repo, 'user.name', { location: 'global' })).toBeUndefined();
    expect(await configGetRaw(repo, 'user.name')).toBe('Changed');
  });

  it('reads and writes an explicit file, and renames and removes sections there', async () => {
    const file = join(tempDir, 'extra.config');
    await configSetRaw(repo, 'extra.one', '1', { file });
    await configSetRaw(repo, 'extra.two', '2', { file, add: true });
    expect(await configGetRaw(repo, 'extra.one')).toBeUndefined();
    expect(await configGetRaw(repo, 'extra.one', { file })).toBe('1');
    expect((await configList(repo, { file })).map((entry) => entry.key)).toEqual([
      'extra.one',
      'extra.two',
    ]);

    await configRenameSection(repo, 'extra', 'moved', { file });
    expect(await configGetRaw(repo, 'moved.two', { file })).toBe('2');
    await configRemoveSection(repo, 'moved', { file });
    expect(await configList(repo, { file })).toEqual([]);
  });

  it('reads a blob', async () => {
    await writeFile(join(repo.workdir, 'shared.config'), '[shared]\n\tvalue = from-blob\n');
    await add(repo, 'shared.config');
    await commit(repo, { message: 'shared config' });
    expect(await configGetRaw(repo, 'shared.value', { blob: 'HEAD:shared.config' })).toBe(
      'from-blob',
    );
    expect(
      (await configList(repo, { blob: 'HEAD:shared.config' })).map((entry) => entry.key),
    ).toEqual(['shared.value']);
  });

  it('reads typed values from a file, last value winning', async () => {
    const file = join(tempDir, 'typed.config');
    await writeFile(file, '[core]\n\tpager = first\n\tpager = second\n');
    expect(await configGet(repo, 'core.pager', { file })).toBe('second');
    expect(await configGetAll(repo, 'core.pager', { file })).toEqual(['first', 'second']);
  });

  it('throws for a blob Git cannot resolve instead of reading it as unset', async () => {
    await expect(configGetRaw(repo, 'a.b', { blob: 'HEAD:missing' })).rejects.toBeInstanceOf(
      GitError,
    );
    await expect(configGet(repo, 'core.pager', { blob: 'HEAD:missing' })).rejects.toBeInstanceOf(
      GitError,
    );
  });

  it('applies a default for a blob only when the blob resolves', async () => {
    await expect(
      configGetRaw(repo, 'a.b', { blob: 'HEAD:missing', default: 'fallback' }),
    ).rejects.toBeInstanceOf(GitError);
    await writeFile(join(repo.workdir, 'shared.config'), '[shared]\n\tvalue = from-blob\n');
    await add(repo, 'shared.config');
    await commit(repo, { message: 'shared config' });
    const blob = 'HEAD:shared.config';
    expect(await configGetRaw(repo, 'shared.value', { blob, default: 'fallback' })).toBe(
      'from-blob',
    );
    expect(await configGetRaw(repo, 'a.b', { blob, default: 'fallback' })).toBe('fallback');
    // The default still goes through --type once Git sees it.
    expect(await configGetRaw(repo, 'a.b', { blob, default: 'yes', type: 'bool' })).toBe('true');
  });

  it('throws for a file Git cannot read instead of reading it as unset', async () => {
    const dir = join(tempDir, 'not-a-file');
    await mkdir(dir);
    await expect(configGetRaw(repo, 'a.b', { file: dir })).rejects.toBeInstanceOf(GitError);
    await expect(configGetAll(repo, 'core.pager', { file: dir })).rejects.toBeInstanceOf(GitError);
    // A file that does not exist holds no keys, as Git reports it.
    expect(await configGetRaw(repo, 'a.b', { file: join(tempDir, 'absent') })).toBeUndefined();
  });

  it('throws when Git reports an unreadable source but exits 0', async () => {
    const dir = join(tempDir, 'not-a-file');
    await mkdir(dir);
    // Git prints the default after "unable to access" and exits 0.
    await expect(
      configGetRaw(repo, 'a.b', { file: dir, default: 'fallback' }),
    ).rejects.toBeInstanceOf(GitError);
    // Git prints the values before a syntax error in a blob and exits 0.
    await writeFile(join(repo.workdir, 'broken.config'), '[core]\n\tpager = partial\n[broken\n');
    await add(repo, 'broken.config');
    await commit(repo, { message: 'broken config' });
    const blob = 'HEAD:broken.config';
    await expect(configGetRaw(repo, 'core.pager', { blob })).rejects.toBeInstanceOf(GitError);
    await expect(configGet(repo, 'core.pager', { blob })).rejects.toBeInstanceOf(GitError);
    // A file that does not exist still takes the default.
    expect(
      await configGetRaw(repo, 'a.b', { file: join(tempDir, 'absent'), default: 'fallback' }),
    ).toBe('fallback');
  });

  it('keeps Git messages untranslated for blob and file reads in a localized context', async () => {
    // The read failure is recognised by Git's untranslated diagnostic prefixes, so a context with
    // localizedMessages still runs blob and file reads without translations.
    const node = createNodeAdapters();
    const seen: { argv: string[]; textDomainDir: string | undefined }[] = [];
    const spawn = node.exec.spawn.bind(node.exec);
    node.exec.spawn = (options, handlers) => {
      seen.push({ argv: options.argv, textDomainDir: options.env?.GIT_TEXTDOMAINDIR });
      return spawn(options, handlers);
    };
    const localized = await createGit({
      adapters: node,
      env: { HOME: tempDir, GIT_CONFIG_GLOBAL: globalFile, GIT_CONFIG_NOSYSTEM: '1' },
      localizedMessages: true,
      useLegacyVersion: process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true',
    });
    const localizedRepo = await localized.open(repo.workdir);
    const dir = join(tempDir, 'not-a-file');
    await mkdir(dir);
    await expect(
      configGetRaw(localizedRepo, 'a.b', { file: dir, default: 'fallback' }),
    ).rejects.toBeInstanceOf(GitError);
    await expect(
      configGet(localizedRepo, 'user.name', { blob: 'HEAD:absent.config' }),
    ).rejects.toBeInstanceOf(GitError);
    expect(await configGetRaw(localizedRepo, 'user.name')).toBe('Local User');
    const reads = seen.filter(({ argv }) => argv.includes('config'));
    const sourceReads = reads.filter(({ argv }) =>
      argv.some((arg) => arg.startsWith('--file=') || arg.startsWith('--blob=')),
    );
    expect(sourceReads).toHaveLength(2);
    for (const { textDomainDir } of sourceReads) {
      expect(textDomainDir).toBeDefined();
    }
    // Other reads keep the context's translations.
    const merged = reads.filter((read) => !sourceReads.includes(read));
    expect(merged.at(-1)?.textDomainDir).toBeUndefined();
  });

  it.each([
    ['GIT_TRACE and the GIT_TRACE2 formats', { GIT_TRACE2: '1', GIT_TRACE2_PERF: '1' }],
    [
      'the GIT_TRACE2 brief formats',
      { GIT_TRACE2: '1', GIT_TRACE2_BRIEF: '1', GIT_TRACE2_PERF: '1', GIT_TRACE2_PERF_BRIEF: '1' },
    ],
  ])('reads through %s on stderr', async (_name, trace2) => {
    const traced = await createGit({
      adapters: createNodeAdapters(),
      env: {
        HOME: tempDir,
        XDG_CONFIG_HOME: join(tempDir, 'xdg'),
        GIT_CONFIG_GLOBAL: globalFile,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_TRACE: '1',
        GIT_TRACE2_EVENT: '1',
        ...trace2,
      },
      useLegacyVersion: process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true',
    });
    const tracedRepo = (await traced.open(repo.workdir)) as WorktreeRepo;
    await writeFile(join(repo.workdir, 'shared.config'), '[shared]\n\tvalue = from-blob\n');
    await add(repo, 'shared.config');
    await commit(repo, { message: 'shared config' });
    expect(await configGetRaw(tracedRepo, 'a.b', { blob: 'HEAD:shared.config' })).toBeUndefined();
    expect(await configGetRaw(tracedRepo, 'shared.value', { blob: 'HEAD:shared.config' })).toBe(
      'from-blob',
    );
    expect(await configGet(tracedRepo, 'core.pager', { file: globalFile })).toBe('global-pager');
    expect(
      await configGetRaw(tracedRepo, 'a.b', { file: join(tempDir, 'absent') }),
    ).toBeUndefined();
    await expect(configGetRaw(tracedRepo, 'a.b', { blob: 'HEAD:missing' })).rejects.toBeInstanceOf(
      GitError,
    );
    const dir = join(tempDir, 'not-a-file');
    await mkdir(dir, { recursive: true });
    await expect(
      configGetRaw(tracedRepo, 'a.b', { file: dir, default: 'fallback' }),
    ).rejects.toBeInstanceOf(GitError);
  });

  it('refuses before Git runs what Git refuses', async () => {
    const refused: [() => Promise<unknown>, RegExp][] = [
      [
        () => configGetRaw(repo, 'user.name', { location: 'local', file: 'x' } as never),
        /only one of location, file and blob/,
      ],
      [
        () => configList(repo, { file: 'x', blob: 'HEAD:x' } as never),
        /only one of location, file and blob/,
      ],
      [() => configGetRaw(repo, 'user.name', { file: '' }), /file must be a nonempty path/],
      [() => configGetRaw(repo, 'user.name', { blob: '' }), /blob must be a nonempty object/],
      [
        () => configSetRaw(repo, 'a.b', 'c', { blob: 'HEAD:x' } as never),
        /cannot write a config blob/,
      ],
      [
        () => configRemoveSection(repo, 'a', { blob: 'HEAD:x' } as never),
        /cannot write a config blob/,
      ],
      [
        () => configGetRaw(repo, 'user.name', { location: 'repository' } as never),
        /location must be one of local, worktree, global, system/,
      ],
    ];
    for (const [call, message] of refused) {
      const error = await call().catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(GitArgumentError);
      expect((error as Error).message).toMatch(message);
    }
    // Nothing above reached Git: the local file is unchanged.
    expect(await configGetRaw(repo, 'a.b')).toBeUndefined();
  });
});
