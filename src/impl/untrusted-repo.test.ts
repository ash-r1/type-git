/** `openUntrustedRepo(ctx, path)` keeps the repository's own hooks and config from running programs. */

import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import { GitError } from '../core/types.js';
import {
  isDataOnlyRepoConfigEntry,
  isNetworkRemoteUrl,
  parseScopedConfigList,
  UNTRUSTED_REPO_MIN_GIT_VERSION,
  unsafeRepoConfigKeys,
  untrustedRepoConfigOverrides,
} from '../core/untrusted-repo.js';
import { compareVersions, parseVersion } from '../internal/version.js';
import { CliRunner } from '../runner/cli-runner.js';

/** Whether the Git under test supports untrusted mode (the legacy CI job runs Git 2.25). */
const GIT_VERSION: string = parseVersion(
  execFileSync('git', ['--version']).toString().replace('git version ', ''),
).join('.');
const SUPPORTS_UNTRUSTED: boolean =
  compareVersions(GIT_VERSION, UNTRUSTED_REPO_MIN_GIT_VERSION) >= 0;

function gitIn(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd }).toString();
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Expect `promise` to reject with an `UnsafeRepoConfig` error naming `keys`. */
async function expectRefused(promise: Promise<unknown>, keys: string[]): Promise<void> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(GitError);
  expect((error as GitError).kind).toBe('UnsafeRepoConfig');
  for (const key of keys) {
    expect((error as GitError).message).toContain(key);
  }
}

describe('isDataOnlyRepoConfigEntry', () => {
  it('accepts the keys git init and git clone write', () => {
    for (const key of [
      'core.repositoryformatversion',
      'core.filemode',
      'core.bare',
      'core.logallrefupdates',
      'core.ignorecase',
      'core.precomposeunicode',
      'remote.origin.fetch',
      'branch.main.merge',
      'submodule.lib.active',
      'lfs.repositoryformatversion',
      'index.sparse',
      'lfs.https://example.com/repo.git/info/lfs.access',
    ]) {
      expect(isDataOnlyRepoConfigEntry(key, 'x')).toBe(true);
    }
    for (const key of ['remote.origin.url', 'remote.my.dotted.name.pushurl', 'submodule.lib.url']) {
      expect(isDataOnlyRepoConfigEntry(key, 'https://example.com/repo.git')).toBe(true);
    }
    expect(isDataOnlyRepoConfigEntry('branch.main.remote', 'origin')).toBe(true);
  });

  it('accepts only network remote URLs', () => {
    for (const url of [
      'https://example.com/repo.git',
      'HTTP://example.com/repo.git',
      'ssh://git@example.com/repo.git',
      'git://example.com/repo.git',
      'git@github.com:owner/repo.git',
      'example.com:repo.git',
    ]) {
      expect(isNetworkRemoteUrl(url)).toBe(true);
    }
    for (const url of [
      '/srv/evil.git',
      '.git/evil.git',
      '../evil',
      'evil',
      '.',
      'file:///srv/evil.git',
      'C:/evil.git',
      'C:\\evil.git',
      '\\\\server\\share\\evil.git',
      'ext::sh -c evil',
      'fd::3',
      'evil::https://example.com/repo.git',
      'foo://example.com/repo.git',
      'https:///evil',
      './host:path',
      '',
    ]) {
      expect(isNetworkRemoteUrl(url)).toBe(false);
      expect(isDataOnlyRepoConfigEntry('remote.origin.url', url)).toBe(false);
    }
    expect(isDataOnlyRepoConfigEntry('remote.origin.url', undefined)).toBe(false);
  });

  it('accepts extensions.partialClone only when it names a remote', () => {
    expect(isDataOnlyRepoConfigEntry('extensions.partialClone', 'origin')).toBe(true);
    for (const value of ['../evil.git', '/srv/evil.git', 'https://x/y', '.', '']) {
      expect(isDataOnlyRepoConfigEntry('extensions.partialClone', value)).toBe(false);
    }
  });

  it('refuses a branch remote that spells a path or URL instead of a remote name', () => {
    for (const value of ['.', '.git/evil.git', '/srv/evil.git', 'https://x/y', 'a/b', 'C:x']) {
      expect(isDataOnlyRepoConfigEntry('branch.main.remote', value)).toBe(false);
      expect(isDataOnlyRepoConfigEntry('branch.main.pushRemote', value)).toBe(false);
    }
  });

  it('refuses rebase modes that start an editor', () => {
    for (const value of ['interactive', 'I', 'Interactive']) {
      expect(isDataOnlyRepoConfigEntry('pull.rebase', value)).toBe(false);
      expect(isDataOnlyRepoConfigEntry('branch.main.rebase', value)).toBe(false);
    }
    for (const value of ['true', 'false', 'merges']) {
      expect(isDataOnlyRepoConfigEntry('pull.rebase', value)).toBe(true);
      expect(isDataOnlyRepoConfigEntry('branch.main.rebase', value)).toBe(true);
    }
  });

  it('ignores case in section and variable names but not in subsections', () => {
    expect(isDataOnlyRepoConfigEntry('CORE.BARE', 'false')).toBe(true);
    expect(isDataOnlyRepoConfigEntry('Remote.origin.URL', 'https://example.com/r')).toBe(true);
    expect(isDataOnlyRepoConfigEntry('filter.LFS.clean', 'git-lfs clean -- %f')).toBe(false);
  });

  it('refuses keys that name a program, load files or redirect the worktree', () => {
    for (const key of [
      'core.fsmonitor',
      'core.hooksPath',
      'core.sshCommand',
      'core.gitProxy',
      'core.askPass',
      'core.editor',
      'core.pager',
      'core.worktree',
      'core.alternateRefsCommand',
      'include.path',
      'includeIf.gitdir:/x/.path',
      'alias.st',
      'diff.external',
      'diff.evil.textconv',
      'diff.evil.command',
      'merge.evil.driver',
      'filter.evil.smudge',
      'remote.origin.uploadpack',
      'remote.origin.receivepack',
      'remote.origin.vcs',
      'remote.origin.proxy',
      'submodule.lib.update',
      'url.ext::sh.insteadOf',
      'credential.helper',
      'credential.https://example.com.helper',
      'gpg.program',
      'sequence.editor',
      'trailer.sign.cmd',
      'uploadpack.packObjectsHook',
      'lfs.customtransfer.evil.path',
      'protocol.ext.allow',
      'safe.directory',
      'unknown.key',
      'nodot',
      'trailing.',
    ]) {
      expect(isDataOnlyRepoConfigEntry(key, 'x')).toBe(false);
    }
  });

  it('accepts filter.lfs only with the values git lfs install writes', () => {
    expect(isDataOnlyRepoConfigEntry('filter.lfs.clean', 'git-lfs clean -- %f')).toBe(true);
    expect(isDataOnlyRepoConfigEntry('filter.lfs.smudge', 'git-lfs smudge --skip -- %f')).toBe(
      true,
    );
    expect(isDataOnlyRepoConfigEntry('filter.lfs.process', 'git-lfs filter-process')).toBe(true);
    expect(isDataOnlyRepoConfigEntry('filter.lfs.required', 'true')).toBe(true);
    expect(isDataOnlyRepoConfigEntry('filter.lfs.smudge', 'sh -c evil')).toBe(false);
    expect(isDataOnlyRepoConfigEntry('filter.lfs.process', undefined)).toBe(false);
    expect(isDataOnlyRepoConfigEntry('filter.lfs.textconv', 'git-lfs clean -- %f')).toBe(false);
  });
});

describe('untrustedRepoConfigOverrides', () => {
  it('points hooks at a path that cannot be a directory', () => {
    expect(untrustedRepoConfigOverrides('linux', '/usr/bin/node')).toEqual([
      'core.hooksPath=/dev/null',
      'core.fsmonitor=',
      'protocol.ext.allow=never',
      'safe.bareRepository=explicit',
    ]);
    expect(untrustedRepoConfigOverrides('win32', 'C:\\node\\node.exe')[0]).toBe(
      'core.hooksPath=C:\\node\\node.exe/no-hooks',
    );
  });
});

describe('unsafeRepoConfigKeys', () => {
  it('reads only the local and worktree scopes and reports each key once', () => {
    const stdout =
      'global\0core.fsmonitor\ntrusted\0' +
      'command\0alias.x\n!x\0' +
      'local\0core.bare\nfalse\0' +
      'local\0core.fsmonitor\nevil\0' +
      'local\0alias.st\0' +
      'worktree\0core.fsmonitor\nevil\0' +
      'worktree\0diff.x.textconv\nevil\0';
    const entries = parseScopedConfigList(stdout);
    expect(entries[4]).toEqual({ scope: 'local', key: 'alias.st', value: undefined });
    expect(entries[1]).toEqual({ scope: 'command', key: 'alias.x', value: '!x' });
    expect(unsafeRepoConfigKeys(entries)).toEqual([
      'core.fsmonitor',
      'alias.st',
      'diff.x.textconv',
    ]);
  });

  it('accepts a key that names a remote only for a remote with its own URL', () => {
    const entries = parseScopedConfigList(
      'local\0remote.origin.url\nhttps://example.com/r.git\0' +
        'local\0branch.main.remote\norigin\0' +
        'local\0extensions.partialclone\norigin\0' +
        'local\0branch.main.pushremote\nevil\0' +
        'global\0remote.trusted.url\nhttps://example.com/t.git\0' +
        'local\0branch.dev.remote\ntrusted\0',
    );
    // `evil` has no URL, so Git would read it as a path; `trusted` is not the repository's own.
    expect(unsafeRepoConfigKeys(entries)).toEqual(['branch.main.pushremote', 'branch.dev.remote']);
  });

  it('keeps a newline inside a value', () => {
    expect(parseScopedConfigList('local\0user.name\na\nb\0')).toEqual([
      { scope: 'local', key: 'user.name', value: 'a\nb' },
    ]);
  });
});

describe('CliRunner config overrides', () => {
  function fixture(): { adapters: RuntimeAdapters; spawn: ReturnType<typeof vi.fn> } {
    const spawn = vi
      .fn()
      .mockResolvedValue({ stdout: '', stderr: '', exitCode: 0, aborted: false });
    const adapters = { exec: { spawn }, fs: {} } as unknown as RuntimeAdapters;
    return { adapters, spawn };
  }

  it('passes the overrides with -c after the credential helper, and to companion programs', async () => {
    const { adapters, spawn } = fixture();
    const runner = new CliRunner(adapters, { credential: { helper: 'fixture' } }).withOptions({
      configOverrides: ['a.b=1', "c.d=it's"],
    });
    const context = { type: 'worktree', workdir: '/repo' } as const;
    await runner.run(context, ['status']);
    expect(spawn.mock.calls[0]?.[0].argv).toEqual([
      'git',
      '-c',
      'credential.helper=fixture',
      '-c',
      'a.b=1',
      '-c',
      "c.d=it's",
      '-C',
      '/repo',
      'status',
    ]);
    await runner.runCompanion(context, 'scalar', ['version']);
    expect(spawn.mock.calls[1]?.[0].env.GIT_CONFIG_PARAMETERS).toBe(
      "'credential.helper=fixture' 'a.b=1' 'c.d=it'\\''s'",
    );
  });

  it('keeps the parent overrides when withOptions adds more', async () => {
    const { adapters, spawn } = fixture();
    const runner = new CliRunner(adapters, { configOverrides: ['a.b=1'] })
      .withOptions({ env: { X: '1' } })
      .withOptions({ configOverrides: ['c.d=2'] });
    await runner.run({ type: 'global' }, ['version']);
    expect(spawn.mock.calls[0]?.[0].argv).toEqual(['git', '-c', 'a.b=1', '-c', 'c.d=2', 'version']);
  });
});

describe.runIf(!SUPPORTS_UNTRUSTED)('openUntrustedRepo on old Git', () => {
  it('refuses to open with UnsupportedGitVersion', async () => {
    const git = {
      runtime: createNodeAdapters(),
    };
    const tempDir = await mkdtemp(join(tmpdir(), 'type-git-untrusted-old-'));
    try {
      execFileSync('git', ['init', '-q', tempDir]);
      const error = await tg.openUntrustedRepo(git, tempDir).then(
        () => undefined,
        (reason: unknown) => reason,
      );
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).kind).toBe('UnsupportedGitVersion');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

describe.runIf(SUPPORTS_UNTRUSTED)('openUntrustedRepo and openUntrustedBareRepo', () => {
  let git: GitContext;
  let tempDir: string;
  let work: string;
  let marker: string;
  let script: string;

  beforeAll(async () => {
    git = { runtime: createNodeAdapters() };
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'type-git-untrusted-'));
    work = join(tempDir, 'work');
    marker = join(tempDir, 'ran');
    script = join(tempDir, 'payload.sh');
    // A program that records that it ran; Git runs it through sh on every platform.
    await writeFile(script, `#!/bin/sh\necho ran > "${marker.replace(/\\/g, '/')}"\n`);
    await chmod(script, 0o755);
    execFileSync('git', ['init', '-q', work]);
    gitIn(work, ['config', 'user.name', 'Fixture']);
    gitIn(work, ['config', 'user.email', 'fixture@example.com']);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('opens a repository that git init and git clone created', async () => {
    const repo = await tg.openUntrustedRepo(git, work);
    expect(await tg.status(repo)).toBeDefined();
    const clone = join(tempDir, 'clone');
    execFileSync('git', ['clone', '-q', work, clone]);
    // A clone from a local path records that path, which untrusted mode refuses.
    await expectRefused(tg.openUntrustedRepo(git, clone), ['remote.origin.url']);
    gitIn(clone, ['remote', 'set-url', 'origin', 'https://example.com/repo.git']);
    await expect(tg.openUntrustedRepo(git, clone)).resolves.toBeDefined();
  });

  it('refuses a repository whose config names a program, without running it', async () => {
    const program = script.replace(/\\/g, '/');
    gitIn(work, ['config', 'core.fsmonitor', program]);
    gitIn(work, ['config', 'diff.evil.textconv', program]);
    await expectRefused(tg.openUntrustedRepo(git, work), ['core.fsmonitor', 'diff.evil.textconv']);
    expect(await exists(marker)).toBe(false);
  });

  it('makes the same checks in openUntrustedAnyRepo and openUntrustedBareRepo', async () => {
    const program = script.replace(/\\/g, '/');
    gitIn(work, ['config', 'core.fsmonitor', program]);
    await expectRefused(tg.openUntrustedAnyRepo(git, work), ['core.fsmonitor']);
    const bare = join(tempDir, 'bare.git');
    execFileSync('git', ['init', '-q', '--bare', bare]);
    gitIn(bare, ['config', 'core.fsmonitor', program]);
    await expectRefused(tg.openUntrustedBareRepo(git, bare), ['core.fsmonitor']);
    await expectRefused(tg.openUntrustedAnyRepo(git, bare), ['core.fsmonitor']);
    expect(await exists(marker)).toBe(false);
    // The handles carry the same -c overrides as before.
    gitIn(bare, ['config', '--unset', 'core.fsmonitor']);
    const repo = await tg.openUntrustedAnyRepo(git, bare);
    const hooks = await tg.raw(repo, ['config', 'core.hooksPath']);
    expect(hooks.stdout.trim()).not.toBe('');
  });

  it('refuses keys that come from an included file', async () => {
    const included = join(tempDir, 'included.config');
    await writeFile(included, '[alias]\n\tst = !evil\n');
    gitIn(work, ['config', 'include.path', included.replace(/\\/g, '/')]);
    await expectRefused(tg.openUntrustedRepo(git, work), ['include.path', 'alias.st']);
  });

  it('refuses keys from the worktree scope', async () => {
    gitIn(work, ['config', 'extensions.worktreeConfig', 'true']);
    gitIn(work, ['config', '--worktree', 'core.sshCommand', 'evil']);
    // Git lists section and variable names in lower case.
    await expectRefused(tg.openUntrustedRepo(git, work), ['core.sshcommand']);
  });

  it('refuses unsafe keys in a bare repository', async () => {
    const bare = join(tempDir, 'bare.git');
    execFileSync('git', ['init', '-q', '--bare', bare]);
    await expect(tg.openUntrustedBareRepo(git, bare)).resolves.toBeDefined();
    gitIn(bare, ['config', 'remote.origin.uploadpack', 'evil']);
    await expectRefused(tg.openUntrustedBareRepo(git, bare), ['remote.origin.uploadpack']);
  });

  it('refuses a local-path remote, whose own hooks would run on push', async () => {
    const evil = join(work, '.git', 'evil.git');
    execFileSync('git', ['init', '-q', '--bare', evil]);
    const hook = join(evil, 'hooks', 'pre-receive');
    await writeFile(hook, `#!/bin/sh\nexec sh "${script.replace(/\\/g, '/')}"\n`);
    await chmod(hook, 0o755);
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'init']);
    gitIn(work, ['remote', 'add', 'origin', '.git/evil.git']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['remote.origin.url']);

    // Git drops the -c overrides for the local transport, so the hook would run.
    gitIn(work, ['-c', 'core.hooksPath=/dev/null', 'push', '-q', 'origin', 'HEAD:refs/heads/x']);
    expect(await exists(marker)).toBe(true);
  });

  it('refuses a .git directory, or a path inside one, with a clear message', async () => {
    // Git versions differ on whether safe.bareRepository=explicit stops `-C <worktree>/.git`;
    // either way the open is refused.
    for (const path of [join(work, '.git'), join(work, '.git', 'refs')]) {
      const error = await tg.openUntrustedRepo(git, path).then(
        () => undefined,
        (reason: unknown) => reason,
      );
      expect(error).toBeInstanceOf(GitError);
      // Older Git cannot resolve a path inside .git under `explicit` at all, and Git 2.38 to 2.44
      // refuse the .git directory itself as a bare repository (Git 2.45 allows a worktree's .git).
      expect((error as GitError).message).toMatch(
        /top-level directory|Not a git repository|cannot use bare repository/,
      );
    }
    // The other open functions refuse it too: commands of a handle there would run outside the
    // worktree.
    for (const path of [join(work, '.git'), join(work, '.git', 'refs')]) {
      await expect(tg.openRepo(git, path)).rejects.toThrow(/top-level directory/);
      await expect(tg.openAnyRepo(git, path)).rejects.toThrow(/top-level directory/);
      await expect(tg.openBareRepo(git, path)).rejects.toMatchObject({
        kind: 'NotBareRepo',
        message: expect.stringContaining('top-level directory'),
      });
    }
  });

  it('checks the configuration of populated submodules', async () => {
    const upstream = join(tempDir, 'upstream');
    execFileSync('git', ['init', '-q', upstream]);
    gitIn(upstream, [
      '-c',
      'user.name=F',
      '-c',
      'user.email=f@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'x',
    ]);
    gitIn(work, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'lib']);
    const sub = join(work, 'lib');
    // Clear the local-path URLs that `submodule add` records, which untrusted mode refuses.
    gitIn(work, ['config', 'submodule.lib.url', 'https://example.com/lib.git']);
    gitIn(sub, ['remote', 'set-url', 'origin', 'https://example.com/lib.git']);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();

    gitIn(sub, ['config', 'filter.evil.clean', script.replace(/\\/g, '/')]);
    await expectRefused(tg.openUntrustedRepo(git, work), ['submodule lib', 'filter.evil.clean']);
    const literal = { ...git, env: { ...git.env, GIT_LITERAL_PATHSPECS: '1' } };
    await expectRefused(tg.openUntrustedRepo(literal, work), [
      'submodule lib',
      'filter.evil.clean',
    ]);
    // Git clears these variables inside a submodule, so the checks would read other files.
    for (const [name, value] of <[string, string][]>[
      ['GIT_DIR', join(work, '.git')],
      ['GIT_COMMON_DIR', join(work, '.git')],
      ['GIT_CONFIG', join(tempDir, 'empty-config')],
      ['GIT_NO_REPLACE_OBJECTS', '1'],
    ]) {
      const redirected = { ...git, env: { ...git.env, [name]: value } };
      await expectRefused(tg.openUntrustedRepo(redirected, work), [name]);
    }
    // The same through the open options and through an inherited variable.
    await expectRefused(
      tg.openUntrustedRepo(git, work, { env: { GIT_INDEX_FILE: join(tempDir, 'index') } }),
      ['GIT_INDEX_FILE'],
    );
    vi.stubEnv('GIT_NO_REPLACE_OBJECTS', '1');
    try {
      await expectRefused(tg.openUntrustedRepo(git, work, { inheritEnv: true }), [
        'GIT_NO_REPLACE_OBJECTS',
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
    gitIn(sub, ['config', '--unset', 'filter.evil.clean']);

    // A submodule must keep its own directory as worktree.
    const elsewhere = join(tempDir, 'elsewhere');
    execFileSync('git', ['init', '-q', elsewhere]);
    gitIn(sub, ['config', 'core.worktree', elsewhere.replace(/\\/g, '/')]);
    await expectRefused(tg.openUntrustedRepo(git, work), ['submodule lib', 'core.worktree']);
  });

  it('refuses a submodule directory whose .git file names the superproject Git directory', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'x']);
    const head = gitIn(work, ['rev-parse', 'HEAD']).trim();
    gitIn(work, ['update-index', '--add', '--cacheinfo', `160000,${head},sub`]);
    await mkdir(join(work, 'sub'));
    await writeFile(join(work, 'sub', '.git'), 'gitdir: ../.git\n');
    await expectRefused(tg.openUntrustedRepo(git, work), [
      'submodule sub',
      'Git directory of the repository that contains it',
    ]);
    await rm(join(work, 'sub'), { recursive: true });

    // The same inside a populated submodule, whose worktree setting names its own directory.
    const upstream = join(tempDir, 'upstream');
    execFileSync('git', ['init', '-q', upstream]);
    gitIn(upstream, [
      '-c',
      'user.name=F',
      '-c',
      'user.email=f@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'x',
    ]);
    gitIn(work, ['update-index', '--force-remove', 'sub']);
    gitIn(work, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'lib']);
    gitIn(work, ['config', 'submodule.lib.url', 'https://example.com/lib.git']);
    const lib = join(work, 'lib');
    gitIn(lib, ['remote', 'set-url', 'origin', 'https://example.com/lib.git']);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    gitIn(lib, ['update-index', '--add', '--cacheinfo', `160000,${head},sub`]);
    await mkdir(join(lib, 'sub'));
    await writeFile(join(lib, 'sub', '.git'), 'gitdir: ../../.git/modules/lib\n');
    await expectRefused(tg.openUntrustedRepo(git, work), [
      'submodule lib',
      'submodule sub',
      'Git directory of the repository that contains it',
    ]);
  });

  it('accepts the variables Git passes on to submodules or does not read', async () => {
    for (const env of <Record<string, string>[]>[
      { GIT_PREFIX: 'sub/' },
      { GIT_CONFIG_COUNT: '0' },
      { GIT_CONFIG_PARAMETERS: "'core.quotepath'='false'" },
    ]) {
      await expect(
        tg.openUntrustedRepo({ ...git, env: { ...git.env, ...env } }, work),
      ).resolves.toBeDefined();
    }
  });

  it('refuses a repository-redirecting variable for a bare repository too', async () => {
    const bare = join(tempDir, 'bare.git');
    execFileSync('git', ['init', '-q', '--bare', bare]);
    for (const name of ['GIT_WORK_TREE', 'GIT_OBJECT_DIRECTORY', 'GIT_SHALLOW_FILE']) {
      const redirected = { ...git, env: { ...git.env, [name]: join(tempDir, 'elsewhere') } };
      await expectRefused(tg.openUntrustedBareRepo(redirected, bare), [name]);
    }
  });

  it('asks the file system for a .git entry the directory listing leaves out', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'x']);
    const head = gitIn(work, ['rev-parse', 'HEAD']).trim();
    gitIn(work, ['update-index', '--add', '--cacheinfo', `160000,${head},sub`]);
    await mkdir(join(work, 'sub'));
    await writeFile(join(work, 'sub', 'file'), 'x');
    await writeFile(join(work, 'sub', '.git'), 'gitdir: ../.git\n');
    const runtime = createNodeAdapters();
    const list = runtime.fs.readDirectory?.bind(runtime.fs);
    if (list === undefined) {
      throw new Error('the Node.js adapter lists directories');
    }
    // A listing that matches `.GIT` to `.git` may report the entry under another name.
    const fs = Object.assign(Object.create(runtime.fs) as RuntimeAdapters['fs'], {
      readDirectory: async (path: string): Promise<string[]> =>
        (await list(path)).filter((name) => !(path.endsWith('sub') && name === '.git')),
    });
    await expectRefused(tg.openUntrustedRepo({ runtime: { ...runtime, fs } }, work), [
      'submodule sub',
      'Git directory of the repository that contains it',
    ]);
  });

  // Linux file names are bytes; other platforms refuse a name that is not valid UTF-8.
  it.runIf(process.platform === 'linux')(
    'refuses a worktree whose top-level path is not valid UTF-8',
    async () => {
      // The Git directory lives elsewhere, so only the worktree path has the odd byte.
      const gitDir = join(tempDir, 'gitdir');
      execFileSync('git', ['init', '-q', '--separate-git-dir', gitDir, join(tempDir, 'w')]);
      const odd = Buffer.concat([Buffer.from(join(tempDir, 'w')), Buffer.from([0xff])]);
      renameSync(join(tempDir, 'w'), odd);
      const link = join(tempDir, 'link');
      symlinkSync(odd, link);
      await expectRefused(tg.openUntrustedRepo(git, link), ['U+FFFD']);
    },
  );

  it.skipIf(process.platform === 'win32')(
    'refuses a submodule path that links back to the repository',
    async () => {
      gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'x']);
      const head = gitIn(work, ['rev-parse', 'HEAD']).trim();
      gitIn(work, ['update-index', '--add', '--cacheinfo', `160000,${head},self`]);
      symlinkSync('.', join(work, 'self'));
      await expectRefused(tg.openUntrustedRepo(git, work), [
        'submodule self',
        'Git directory of the repository that contains it',
      ]);
    },
  );

  it.skipIf(process.platform !== 'linux')(
    'refuses a populated submodule whose path is not valid UTF-8',
    async () => {
      gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'x']);
      const head = gitIn(work, ['rev-parse', 'HEAD']).trim();
      const name = Buffer.concat([Buffer.from('lib'), Buffer.from([0xff])]);
      execFileSync('git', ['update-index', '--index-info'], {
        cwd: work,
        input: Buffer.concat([Buffer.from(`160000 ${head} 0\t`), name, Buffer.from('\n')]),
      });
      const dir = Buffer.concat([Buffer.from(`${work}/`), name]);
      mkdirSync(dir);
      writeFileSync(Buffer.concat([dir, Buffer.from('/file')]), 'x');
      await expectRefused(tg.openUntrustedRepo(git, work), ['U+FFFD']);
    },
  );

  it('refuses a partial-clone remote that is not configured, which Git reads as a path', async () => {
    execFileSync('git', ['init', '-q', '--bare', join(work, 'evil.git')]);
    gitIn(work, ['config', 'core.repositoryformatversion', '1']);
    gitIn(work, ['config', 'extensions.partialClone', 'evil.git']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['extensions.partialclone']);

    gitIn(work, ['remote', 'add', 'evil.git', 'https://example.com/repo.git']);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
  });

  it('refuses legacy remotes/ and branches/ files, which define remotes outside the config', async () => {
    for (const dir of ['remotes', 'branches']) {
      const legacy = join(work, '.git', dir);
      await mkdir(legacy, { recursive: true });
      await writeFile(
        join(legacy, 'origin'),
        dir === 'remotes' ? 'URL: ../evil.git\n' : '../evil.git\n',
      );
      await expectRefused(tg.openUntrustedRepo(git, work), [dir]);
      await rm(join(legacy, 'origin'));
    }
    // An empty directory, which `git init` creates for branches/ on some versions, is fine.
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
  });

  it('refuses a repository with a rebase, cherry-pick or revert in progress', async () => {
    for (const dir of ['rebase-merge', 'rebase-apply', 'sequencer']) {
      const state = join(work, '.git', dir);
      await mkdir(state, { recursive: true });
      await writeFile(join(state, 'git-rebase-todo'), `exec ${script.replace(/\\/g, '/')}\n`);
      const error = await tg.openUntrustedRepo(git, work).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(GitError);
      expect((error as GitError).kind).toBe('UnsafeRepoConfig');
      expect((error as GitError).message).toContain(dir);
      expect(await exists(marker)).toBe(false);
      await rm(state, { recursive: true, force: true });
    }
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
  });

  it('checks the operation state of linked worktrees and accepts empty state directories', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    for (const dir of ['rebase-merge', 'rebase-apply', 'sequencer']) {
      await mkdir(join(work, '.git', dir), { recursive: true });
    }
    // Empty directories hold no operation.
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    const state = join(work, '.git', 'worktrees', 'linked', 'rebase-merge');
    await mkdir(state, { recursive: true });
    await writeFile(join(state, 'git-rebase-todo'), 'noop\n');
    for (const path of [work, linked]) {
      const error = await tg.openUntrustedRepo(git, path).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect((error as GitError).kind).toBe('UnsafeRepoConfig');
    }
    // The main worktree's state is checked from a linked worktree as well.
    await rm(state, { recursive: true, force: true });
    const mainState = join(work, '.git', 'rebase-merge');
    await writeFile(join(mainState, 'git-rebase-todo'), 'noop\n');
    const error = await tg.openUntrustedRepo(git, linked).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect((error as GitError).kind).toBe('UnsafeRepoConfig');
  });

  it('reads the config.worktree of every worktree', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    gitIn(work, ['config', 'extensions.worktreeConfig', 'true']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    gitIn(linked, ['config', '--worktree', 'core.fsmonitor', 'evil']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['config.worktree', 'core.fsmonitor']);
    gitIn(linked, ['config', '--worktree', '--unset', 'core.fsmonitor']);
    // The main worktree's file is read from a linked worktree.
    gitIn(work, ['config', '--worktree', 'core.fsmonitor', 'evil']);
    await expectRefused(tg.openUntrustedRepo(git, linked), ['core.fsmonitor']);
  });

  it('checks submodule Git directories that are not checked out', async () => {
    const upstream = join(tempDir, 'upstream');
    execFileSync('git', ['init', '-q', upstream]);
    gitIn(upstream, [
      '-c',
      'user.name=F',
      '-c',
      'user.email=f@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'x',
    ]);
    gitIn(work, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'lib']);
    gitIn(work, ['config', 'submodule.lib.url', 'https://example.com/lib.git']);
    gitIn(join(work, 'lib'), ['remote', 'set-url', 'origin', 'https://example.com/lib.git']);
    gitIn(work, ['commit', '-q', '-m', 'add lib']);
    gitIn(work, ['submodule', 'deinit', '-q', '-f', 'lib']);
    await rm(join(work, 'lib'), { recursive: true, force: true });
    const moduleDir = join(work, '.git', 'modules', 'lib');
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();

    execFileSync('git', ['config', '--file', join(moduleDir, 'config'), 'filter.evil.smudge', 'x']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['submodule lib', 'filter.evil.smudge']);
    execFileSync('git', [
      'config',
      '--file',
      join(moduleDir, 'config'),
      '--unset',
      'filter.evil.smudge',
    ]);

    // A submodule name may contain a slash, and Git directories nest below `modules`.
    const nested = join(moduleDir, 'modules', 'ns', 'inner');
    execFileSync('git', ['init', '-q', '--bare', nested]);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    execFileSync('git', ['config', '--file', join(nested, 'config'), 'core.hooksPath', 'x']);
    await expectRefused(tg.openUntrustedRepo(git, work), [
      'submodule lib) (submodule ns/inner',
      'core.hookspath',
    ]);
  });

  it('opens a repository whose submodule was removed with git rm', async () => {
    const upstream = join(tempDir, 'upstream');
    execFileSync('git', ['init', '-q', upstream]);
    gitIn(upstream, [
      '-c',
      'user.name=F',
      '-c',
      'user.email=f@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'x',
    ]);
    gitIn(work, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'a/lib']);
    gitIn(work, ['config', 'submodule.a/lib.url', 'https://example.com/lib.git']);
    gitIn(join(work, 'a', 'lib'), ['remote', 'set-url', 'origin', 'https://example.com/lib.git']);
    gitIn(work, ['commit', '-q', '-m', 'add lib']);
    // `git rm` keeps the Git directory, whose core.worktree then names a missing directory.
    gitIn(work, ['rm', '-q', 'a/lib']);
    gitIn(work, ['commit', '-q', '-m', 'remove lib']);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
  });

  it('refuses a linked worktree that names another common directory', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    const other = join(tempDir, 'other');
    execFileSync('git', ['init', '-q', '--bare', other]);
    await writeFile(join(work, '.git', 'worktrees', 'linked', 'commondir'), `${other}\n`);
    await expectRefused(tg.openUntrustedRepo(git, work), ['common directory']);
  });

  it('skips a file directly below worktrees', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    await writeFile(join(work, '.git', 'worktrees', '.DS_Store'), '');
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
  });

  it('opens with a leftover directory below worktrees that has no commondir', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    await mkdir(join(work, '.git', 'worktrees', 'old', 'logs'), { recursive: true });
    await writeFile(join(work, '.git', 'worktrees', 'old', 'logs', 'HEAD'), '');
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
  });

  it('does not read the shared configuration for a leftover below worktrees', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    gitIn(work, ['config', 'extensions.worktreeConfig', 'true']);
    gitIn(work, ['config', '--worktree', 'remote.wt.url', 'https://example.com/r.git']);
    gitIn(work, ['config', '--local', 'branch.x.remote', 'wt']);
    await mkdir(join(work, '.git', 'worktrees', 'old', 'logs'), { recursive: true });
    await writeFile(join(work, '.git', 'worktrees', 'old', 'logs', 'HEAD'), '');
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    const leftoverConfig = join(work, '.git', 'worktrees', 'old', 'config.worktree');
    await writeFile(leftoverConfig, '[core]\n\tfilemode = true\n');
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    await writeFile(leftoverConfig, '[core]\n\tfsmonitor = true\n');
    await expectRefused(tg.openUntrustedRepo(git, work), ['core.fsmonitor']);
  });

  it('refuses keys of a remote whose URL the repository does not set', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    gitIn(work, ['config', 'remote.other.fetch', '+refs/heads/*:refs/remotes/other/*']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['remote.other.fetch']);
    gitIn(work, ['config', 'remote.other.url', 'https://example.com/r.git']);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
  });

  it('checks the configuration a linked worktree without gitdir reads', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    gitIn(work, ['config', 'extensions.worktreeConfig', 'true']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    await rm(join(work, '.git', 'worktrees', 'linked', 'gitdir'));
    gitIn(work, ['config', '--worktree', 'remote.wt.url', 'https://example.com/r.git']);
    gitIn(work, ['config', '--local', 'branch.x.remote', 'wt']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['branch.x.remote']);
  });

  it('refuses every key of a remote with an empty name', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    await writeFile(
      join(work, '.git', 'config'),
      `${await readFile(join(work, '.git', 'config'), 'utf8')}[remote ""]\n` +
        '\turl = https://example.com/r.git\n\tfetch = +refs/heads/*:refs/remotes/x/*\n',
    );
    await expectRefused(tg.openUntrustedRepo(git, work), ['remote..fetch']);
  });

  it('accepts the remote a filtered fetch from a URL records', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    gitIn(work, ['config', 'remote.https://example.com/r.git.promisor', 'true']);
    gitIn(work, ['config', 'remote.https://example.com/r.git.partialclonefilter', 'blob:none']);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
  });

  it('refuses a worktrees entry without commondir that is a repository of its own', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    const admin = join(work, '.git', 'worktrees', 'linked');
    await rm(join(admin, 'commondir'));
    await cp(join(work, '.git', 'objects'), join(admin, 'objects'), { recursive: true });
    await cp(join(work, '.git', 'refs'), join(admin, 'refs'), { recursive: true });
    await writeFile(join(admin, 'config'), '[filter "x"]\n\tclean = x\n');
    await expectRefused(tg.openUntrustedRepo(git, work), ['common directory']);
  });

  it.skipIf(process.platform === 'win32')(
    'refuses more submodule Git directories than it checks',
    async () => {
      const target = join(tempDir, 'module.git');
      execFileSync('git', ['init', '-q', '--bare', target]);
      const ns = join(work, '.git', 'modules', 'ns');
      await mkdir(ns, { recursive: true });
      for (let i = 0; i < 260; i++) {
        await symlink(target, join(ns, `m${i}`));
      }
      await expectRefused(tg.openUntrustedRepo(git, work), ['submodule Git directories']);
    },
    // Each Git directory runs several Git commands, which is slow on macOS runners.
    120_000,
  );

  it('checks the submodule Git directories of linked worktrees', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    const moduleDir = join(work, '.git', 'worktrees', 'linked', 'modules', 'lib');
    execFileSync('git', ['init', '-q', '--bare', moduleDir]);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    execFileSync('git', ['config', '--file', join(moduleDir, 'config'), 'filter.x.clean', 'x']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['submodule lib', 'filter.x.clean']);
    await expectRefused(tg.openUntrustedRepo(git, linked), ['filter.x.clean']);
  });

  it('treats a directory named HEAD as part of a submodule name', async () => {
    const moduleDir = join(work, '.git', 'modules', 'deps', 'HEAD');
    execFileSync('git', ['init', '-q', '--bare', moduleDir]);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    execFileSync('git', ['config', '--file', join(moduleDir, 'config'), 'core.hooksPath', 'x']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['submodule deps/HEAD', 'core.hookspath']);
  });

  it.skipIf(process.platform === 'win32')(
    'checks a submodule Git directory whose HEAD links to a ref',
    async () => {
      const moduleDir = join(work, '.git', 'modules', 'lib');
      execFileSync('git', ['init', '-q', '--bare', moduleDir]);
      await rm(join(moduleDir, 'HEAD'));
      await symlink('refs/heads/main', join(moduleDir, 'HEAD'));
      execFileSync('git', ['config', '--file', join(moduleDir, 'config'), 'filter.x.smudge', 'x']);
      await expectRefused(tg.openUntrustedRepo(git, work), ['submodule lib', 'filter.x.smudge']);
    },
  );

  it('checks a modules directory that is itself a Git directory', async () => {
    const modules = join(work, '.git', 'modules');
    execFileSync('git', ['init', '-q', '--bare', modules]);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    execFileSync('git', ['config', '--file', join(modules, 'config'), 'filter.x.smudge', 'x']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['submodule .', 'filter.x.smudge']);
  });

  it('checks the modules of a Git directory that is not registered below worktrees', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    const other = join(tempDir, 'other');
    await mkdir(join(other, '.git'), { recursive: true });
    const head = execFileSync('git', ['-C', work, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
    await writeFile(join(other, '.git', 'HEAD'), head);
    await writeFile(join(other, '.git', 'commondir'), `${join(work, '.git')}\n`);
    await expect(tg.openUntrustedRepo(git, other)).resolves.toBeDefined();
    const moduleDir = join(other, '.git', 'modules', 'lib');
    execFileSync('git', ['init', '-q', '--bare', moduleDir]);
    execFileSync('git', ['config', '--file', join(moduleDir, 'config'), 'filter.x.smudge', 'x']);
    await expectRefused(tg.openUntrustedRepo(git, other), ['submodule lib', 'filter.x.smudge']);
  });

  it.skipIf(process.platform === 'win32')(
    'refuses modules directories that reach more directories than it lists',
    async () => {
      // Each level links twice to the next, so the walk would list 2^16 directories.
      const modules = join(work, '.git', 'modules');
      for (let level = 0; level < 16; level++) {
        await mkdir(join(modules, `l${level}`), { recursive: true });
      }
      await mkdir(join(modules, 'l16'), { recursive: true });
      for (let level = 0; level < 16; level++) {
        for (const name of ['a', 'b']) {
          await symlink(join(modules, `l${level + 1}`), join(modules, `l${level}`, name));
        }
      }
      await writeFile(join(modules, 'l16', 'file'), '');
      await expectRefused(tg.openUntrustedRepo(git, work), ['directories below']);
    },
  );

  it('accepts a branch in config.worktree that names a remote of the repository', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    gitIn(work, ['config', 'extensions.worktreeConfig', 'true']);
    gitIn(work, ['remote', 'add', 'origin', 'https://example.com/r.git']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    gitIn(linked, ['config', '--worktree', 'branch.x.remote', 'origin']);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
  });

  it('checks each config.worktree with the remotes that worktree sees', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    gitIn(work, ['config', 'extensions.worktreeConfig', 'true']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    // A remote defined only in the opened worktree's own file is not one the linked worktree has.
    gitIn(work, ['config', '--worktree', 'remote.wt.url', 'https://example.com/r.git']);
    gitIn(linked, ['config', '--worktree', 'branch.x.remote', 'wt']);
    await expectRefused(tg.openUntrustedRepo(git, work), ['branch.x.remote']);
    // The same remote defined in the linked worktree's own file is one it has.
    gitIn(work, ['config', '--worktree', '--unset', 'remote.wt.url']);
    gitIn(linked, ['config', '--worktree', 'remote.wt.url', 'https://example.com/r.git']);
    await expect(tg.openUntrustedRepo(git, work)).resolves.toBeDefined();
    await expect(tg.openUntrustedRepo(git, linked)).resolves.toBeDefined();
  });

  it('refuses a shared key that names a remote only the opened worktree defines', async () => {
    gitIn(work, ['commit', '-q', '--allow-empty', '-m', 'initial']);
    gitIn(work, ['config', 'extensions.worktreeConfig', 'true']);
    const linked = join(tempDir, 'linked');
    gitIn(work, ['worktree', 'add', '-q', '--detach', linked]);
    gitIn(work, ['config', '--worktree', 'remote.wt.url', 'https://example.com/r.git']);
    gitIn(work, ['config', '--local', 'branch.x.remote', 'wt']);
    // The linked worktree has no config.worktree, and reads `wt` as a path.
    await expectRefused(tg.openUntrustedRepo(git, work), ['branch.x.remote']);
    await expectRefused(tg.openUntrustedRepo(git, linked), ['branch.x.remote']);
  });

  it('lists submodules the same way when GIT_LITERAL_PATHSPECS is set', async () => {
    const upstream = join(tempDir, 'upstream');
    execFileSync('git', ['init', '-q', upstream]);
    gitIn(upstream, [
      '-c',
      'user.name=F',
      '-c',
      'user.email=f@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'x',
    ]);
    gitIn(work, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'lib']);
    const sub = join(work, 'lib');
    gitIn(work, ['config', 'submodule.lib.url', 'https://example.com/lib.git']);
    gitIn(sub, ['remote', 'set-url', 'origin', 'https://example.com/lib.git']);
    gitIn(sub, ['config', 'core.worktree', join(tempDir, 'elsewhere').replace(/\\/g, '/')]);
    const literal = { ...git, env: { GIT_LITERAL_PATHSPECS: '1' } };
    await expectRefused(tg.openUntrustedRepo(literal, work), ['submodule lib', 'core.worktree']);
  });

  it('refuses when the file system adapter lists the Git directory as empty', async () => {
    const runtime = createNodeAdapters();
    // The adapter's other methods stay on its prototype.
    const fs = Object.assign(Object.create(runtime.fs) as RuntimeAdapters['fs'], {
      readDirectory: async (): Promise<string[]> => [],
    });
    const blind = { runtime: { ...runtime, fs } };
    const error = await tg.openUntrustedRepo(blind, work).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect((error as GitError).kind).toBe('UnsafeRepoConfig');
    expect((error as GitError).message).toContain('cannot be read');
  });

  // Linux file names are bytes; other platforms refuse a name that is not valid UTF-8.
  it.runIf(process.platform === 'linux')(
    'refuses a linked worktree whose name is not valid UTF-8',
    async () => {
      const name = Buffer.concat([
        Buffer.from(join(work, '.git', 'worktrees', 'x')),
        Buffer.from([0xff]),
      ]);
      await mkdir(name, { recursive: true });
      const error = await tg.openUntrustedRepo(git, work).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect((error as GitError).kind).toBe('UnsafeRepoConfig');
    },
  );

  // Windows does not allow a newline or carriage return in a file name.
  it.skipIf(process.platform === 'win32').each([
    ['a newline inside', join('name\nsuffix', 'work')],
    ['a carriage return at the end of', 'work\r'],
  ])(
    'keeps %s the repository path when it checks legacy files and submodules',
    async (_what, name) => {
      const odd = join(tempDir, name);
      await mkdir(odd, { recursive: true });
      execFileSync('git', ['init', '-q', odd]);
      const upstream = join(tempDir, 'upstream');
      execFileSync('git', ['init', '-q', upstream]);
      gitIn(upstream, [
        '-c',
        'user.name=F',
        '-c',
        'user.email=f@example.com',
        'commit',
        '-q',
        '--allow-empty',
        '-m',
        'x',
      ]);
      gitIn(odd, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'lib']);
      const sub = join(odd, 'lib');
      gitIn(odd, ['config', 'submodule.lib.url', 'https://example.com/lib.git']);
      gitIn(sub, ['remote', 'set-url', 'origin', 'https://example.com/lib.git']);
      await expect(tg.openUntrustedRepo(git, odd)).resolves.toBeDefined();

      gitIn(sub, ['config', 'filter.evil.clean', script]);
      await expectRefused(tg.openUntrustedRepo(git, odd), ['submodule lib', 'filter.evil.clean']);
      gitIn(sub, ['config', '--unset', 'filter.evil.clean']);

      const legacy = join(odd, '.git', 'remotes');
      await mkdir(legacy, { recursive: true });
      await writeFile(join(legacy, 'origin'), 'URL: ../evil.git\n');
      await expectRefused(tg.openUntrustedRepo(git, odd), ['remotes']);
    },
  );

  it('opens a repository without untrusted mode as before', async () => {
    gitIn(work, ['config', 'alias.st', 'status']);
    await expect(tg.openRepo(git, work)).resolves.toBeDefined();
  });

  it('runs no hook from the repository', async () => {
    const hook = join(work, '.git', 'hooks', 'pre-commit');
    await writeFile(hook, `#!/bin/sh\nexec sh "${script.replace(/\\/g, '/')}"\n`);
    await chmod(hook, 0o755);

    const untrusted = await tg.openUntrustedRepo(git, work);
    await tg.commit(untrusted, { message: 'untrusted', allowEmpty: true });
    expect(await exists(marker)).toBe(false);

    // The same hook runs without untrusted mode, so the check above is meaningful.
    const trusted = await tg.openRepo(git, work);
    await tg.commit(trusted, { message: 'trusted', allowEmpty: true });
    expect(await exists(marker)).toBe(true);
  });

  it('passes the overrides to every command, including raw()', async () => {
    const argvs: string[][] = [];
    const audited = {
      runtime: createNodeAdapters(),
      audit: { onAudit: (event) => event.type === 'start' && argvs.push(event.argv) },
    } satisfies tg.GitContext;
    argvs.length = 0;
    const repo = await tg.openUntrustedRepo(audited, work);
    await tg.raw(repo, ['status']);
    const expected = untrustedRepoConfigOverrides().flatMap((parameter) => ['-c', parameter]);
    // Every command carries the overrides, the version probe that opening starts with too.
    expect(argvs.length).toBeGreaterThan(0);
    for (const argv of argvs) {
      expect(argv.slice(1, 1 + expected.length)).toEqual(expected);
    }
  });
});
