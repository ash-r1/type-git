/**
 * CliRunner tests
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RuntimeAdapters, SpawnResult } from '../core/adapters.js';
import type {
  AuditEvent,
  ExecutionContext,
  GitProgress,
  LfsProgress,
  TraceEvent,
} from '../core/types.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { StrictCommandRunner } from '../strict/command-runner.js';
import { CliRunner, isRootedPath } from './cli-runner.js';

// Mock adapters
function createMockAdapters(spawnResult?: Partial<SpawnResult>): RuntimeAdapters {
  return {
    exec: {
      getCapabilities: () => ({
        canSpawnProcess: true,
        canReadEnv: true,
        canWriteTemp: true,
        supportsAbortSignal: true,
        supportsKillSignal: true,
        runtime: 'node' as const,
      }),
      spawn: vi.fn().mockResolvedValue({
        stdout: '',
        stderr: '',
        exitCode: 0,
        aborted: false,
        ...spawnResult,
      }),
    },
    fs: {
      createTempFile: vi.fn().mockResolvedValue('/tmp/type-git-lfs-123/temp'),
      tail: vi.fn().mockResolvedValue(undefined),
      deleteFile: vi.fn().mockResolvedValue(undefined),
      deleteDirectory: vi.fn().mockResolvedValue(undefined),
      exists: vi.fn().mockResolvedValue(true),
      writeFile: vi.fn().mockResolvedValue(undefined),
    },
  };
}

// The PATH variable key as it appears in this platform's process.env.
// Windows commonly stores it as `Path` (case-insensitive), other platforms use `PATH`.
const PATH_KEY = Object.keys(process.env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';

// A quoted, drive-rooted, or (anchored on a POSIX test host) slash-rooted PATH entry.
const ROOTED_WINDOWS_ENTRY = /^(?:"|[A-Za-z]:\\|\/)/;

describe('CliRunner', () => {
  describe('run', () => {
    it('should execute command with global context', async () => {
      const adapters = createMockAdapters({ stdout: 'output' });
      const runner = new CliRunner(adapters);

      const result = await runner.run({ type: 'global' }, ['version']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          argv: ['git', 'version'],
        }),
        undefined,
      );
      expect(result.stdout).toBe('output');
    });

    it('should add -C flag for worktree context', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);

      await runner.run({ type: 'worktree', workdir: '/repo' }, ['status']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          argv: ['git', '-C', '/repo', 'status'],
          cwd: '/repo',
        }),
        undefined,
      );
    });

    it('should add --git-dir flag for bare context', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);

      await runner.run({ type: 'bare', gitDir: '/repo.git' }, ['log']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          argv: ['git', '--git-dir', '/repo.git', 'log'],
          cwd: '/repo.git',
        }),
        undefined,
      );
    });

    it.each([
      ['win32', 'C:\\repo', true],
      ['win32', 'C:/repo', true],
      ['win32', '\\\\server\\share\\repo', true],
      ['win32', '\\repo', true],
      ['win32', '/repo', true],
      ['win32', 'C:repo', false],
      ['win32', 'repo', false],
      ['win32', './repo', false],
      ['linux', '/repo', true],
      ['linux', '\\repo', false],
      ['linux', 'C:/repo', false],
      ['linux', 'C:\\repo', false],
      ['darwin', 'repo', false],
      ['darwin', '', false],
    ])('treats %s path %j as rooted: %s', (platform, path, rooted) => {
      expect(isRootedPath(path, platform)).toBe(rooted);
    });

    it('anchors a relative gitBinary path to the caller when Git runs in the repository', async () => {
      const adapters = createMockAdapters();
      const sep = process.platform === 'win32' ? '\\' : '/';
      const runner = new CliRunner(adapters, { gitBinary: `.${sep}tools${sep}git` });

      await runner.run({ type: 'bare', gitDir: '/repo.git' }, ['log']);
      await runner.run({ type: 'worktree', workdir: 'repo' }, ['status']);
      await runner.run({ type: 'global' }, ['version']);
      await new CliRunner(adapters, { gitBinary: 'git' }).run(
        { type: 'worktree', workdir: '/repo' },
        ['status'],
      );

      expect(vi.mocked(adapters.exec.spawn).mock.calls.map(([options]) => options.argv[0])).toEqual(
        [
          `${process.cwd()}${sep}.${sep}tools${sep}git`,
          `.${sep}tools${sep}git`,
          `.${sep}tools${sep}git`,
          'git',
        ],
      );
    });

    it.each([
      ['/repo', '/repo'],
      ['repo', undefined],
      ['./repo', undefined],
    ])('runs Git in %s only when that path is rooted', async (path, cwd) => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);

      await runner.run({ type: 'worktree', workdir: path }, ['status']);
      await runner.run({ type: 'bare', gitDir: path }, ['log']);

      const calls = vi.mocked(adapters.exec.spawn).mock.calls;
      expect(calls.map(([options]) => options.cwd)).toEqual([cwd, cwd]);
      expect(calls.map(([options]) => options.argv.slice(1, 3))).toEqual([
        ['-C', path],
        ['--git-dir', path],
      ]);
    });

    it('should use custom git binary', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, { gitBinary: '/usr/local/bin/git' });

      await runner.run({ type: 'global' }, ['version']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          argv: ['/usr/local/bin/git', 'version'],
        }),
        undefined,
      );
    });

    it('should set up LFS progress environment when onLfsProgress provided', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const onLfsProgress = vi.fn();

      await runner.run({ type: 'global' }, ['lfs', 'pull'], { onLfsProgress });

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          env: expect.objectContaining({
            GIT_LFS_FORCE_PROGRESS: '1',
          }),
        }),
        expect.objectContaining({
          onStderr: expect.any(Function),
        }),
      );
    });

    it('should pass abort signal', async () => {
      const adapters = createMockAdapters({ aborted: true });
      const runner = new CliRunner(adapters);
      const controller = new AbortController();

      const result = await runner.run({ type: 'global' }, ['clone', 'url'], {
        signal: controller.signal,
      });

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          signal: controller.signal,
        }),
        undefined,
      );
      expect(result.aborted).toBe(true);
    });
  });

  describe('mapError', () => {
    let runner: CliRunner;
    let context: ExecutionContext;

    beforeEach(() => {
      runner = new CliRunner(createMockAdapters());
      context = { type: 'worktree', workdir: '/repo' };
    });

    it('should return null for successful result', () => {
      const result = { stdout: '', stderr: '', exitCode: 0, aborted: false };
      const error = runner.mapError(result, context, ['git', 'status']);

      expect(error).toBeNull();
    });

    it('should return Aborted error when aborted', () => {
      const result = { stdout: '', stderr: '', exitCode: 128, aborted: true };
      const error = runner.mapError(result, context, ['git', 'clone']);

      expect(error).toBeInstanceOf(GitError);
      expect(error?.kind).toBe('Aborted');
    });

    it('should return NonZeroExit for failed command', () => {
      const result = {
        stdout: '',
        stderr: 'fatal: not a git repository',
        exitCode: 128,
        aborted: false,
      };
      const error = runner.mapError(result, context, ['git', 'status']);

      expect(error).toBeInstanceOf(GitError);
      expect(error?.kind).toBe('NonZeroExit');
      expect(error?.message).toBe('not a git repository');
    });

    it('should extract error message from fatal:', () => {
      const result = {
        stdout: '',
        stderr: 'fatal: pathspec did not match any files',
        exitCode: 128,
        aborted: false,
      };
      const error = runner.mapError(result, context, ['git', 'checkout']);

      expect(error?.message).toBe('pathspec did not match any files');
    });

    it('reads the error line before the closing line of cherry-pick and revert', () => {
      for (const command of ['cherry-pick', 'revert']) {
        const error = runner.mapError(
          {
            stdout: '',
            stderr: `error: commit 1a2b is a merge but no -m option was given.\nfatal: ${command} failed\n`,
            exitCode: 128,
            aborted: false,
          },
          context,
          ['git', command, 'HEAD'],
        );
        expect(error?.message).toBe('commit 1a2b is a merge but no -m option was given.');
      }
      // An `error:` inside an earlier warning line is not the reason.
      const warned = runner.mapError(
        {
          stdout: '',
          stderr:
            'warning: hook said error: lint\nerror: your local changes would be overwritten by cherry-pick.\nhint: commit your changes or stash them to proceed.\nfatal: cherry-pick failed\n',
          exitCode: 128,
          aborted: false,
        },
        context,
        ['git', 'cherry-pick', 'HEAD'],
      );
      expect(warned?.message).toBe('your local changes would be overwritten by cherry-pick.');
      // Any other fatal line still wins over an earlier error line.
      const other = runner.mapError(
        {
          stdout: '',
          stderr: 'error: unsupported value for gpg.format: ssh\nfatal: bad config variable\n',
          exitCode: 128,
          aborted: false,
        },
        context,
        ['git', 'revert', 'HEAD'],
      );
      expect(other?.message).toBe('bad config variable');
    });

    it("reads a proxy's 407 from Git's own line, not from a server's text after a carriage return", () => {
      const url = "'https://example.com/repo.git/'";
      const forged = runner.mapError(
        {
          stdout: '',
          stderr: `remote: notice\rfatal: unable to access ${url}: The requested URL returned error: 407\nfatal: unable to access ${url}: The requested URL returned error: 500\n`,
          exitCode: 128,
          aborted: false,
        },
        context,
        ['git', 'fetch'],
      );
      expect(forged?.category).not.toBe('auth');
      expect(forged?.needsProxyAuthentication()).toBe(false);
      const real = runner.mapError(
        {
          stdout: '',
          stderr: `fatal: unable to access ${url}: CONNECT tunnel failed, response 407\n`,
          exitCode: 128,
          aborted: false,
        },
        context,
        ['git', 'fetch'],
      );
      expect(real?.category).toBe('auth');
      expect(real?.needsProxyAuthentication()).toBe(true);
    });

    it('should include context in error', () => {
      const result = { stdout: 'out', stderr: 'err', exitCode: 1, aborted: false };
      const error = runner.mapError(result, context, ['git', '-C', '/repo', 'status']);

      expect(error?.context.workdir).toBe('/repo');
      expect(error?.context.stdout).toBe('out');
      expect(error?.context.stderr).toBe('err');
    });
  });

  describe('runOrThrow', () => {
    it('should return result on success', async () => {
      const adapters = createMockAdapters({ stdout: 'success', exitCode: 0 });
      const runner = new CliRunner(adapters);

      const result = await runner.runOrThrow({ type: 'global' }, ['version']);

      expect(result.stdout).toBe('success');
    });

    it('should throw GitError on failure', async () => {
      const adapters = createMockAdapters({
        stderr: 'fatal: error message',
        exitCode: 128,
      });
      const runner = new CliRunner(adapters);

      await expect(runner.runOrThrow({ type: 'global' }, ['bad-command'])).rejects.toThrow(
        GitError,
      );
    });
  });

  describe('environment options', () => {
    it('should apply custom environment variables', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        env: { CUSTOM_VAR: 'value', GIT_TERMINAL_PROMPT: '0' },
      });

      await runner.run({ type: 'global' }, ['version']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          env: expect.objectContaining({
            CUSTOM_VAR: 'value',
            GIT_TERMINAL_PROMPT: '0',
          }),
        }),
        undefined,
      );
    });

    it('should apply home directory override', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, { home: '/custom/home' });

      await runner.run({ type: 'global' }, ['version']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          env: expect.objectContaining({
            HOME: '/custom/home',
            USERPROFILE: '/custom/home',
          }),
        }),
        undefined,
      );
    });

    it('should apply PATH prefix', async () => {
      const adapters = createMockAdapters();
      const originalPath = process.env[PATH_KEY];
      const runner = new CliRunner(adapters, { pathPrefix: ['/custom/bin', '/another/bin'] });

      await runner.run({ type: 'global' }, ['version']);

      const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const envArg = spawnCall[0].env;
      expect(envArg[PATH_KEY]).toContain('/custom/bin');
      expect(envArg[PATH_KEY]).toContain('/another/bin');
      expect(envArg[PATH_KEY]).toContain(originalPath);
    });

    it('anchors relative PATH prefixes to the caller directory', async () => {
      const adapters = createMockAdapters();
      const windows = process.platform === 'win32';
      const sep = windows ? '\\' : '/';
      const runner = new CliRunner(adapters, { pathPrefix: [`.${sep}tools`, '/abs/bin', ''] });

      await runner.run({ type: 'bare', gitDir: '/repo.git' }, ['log']);

      const envArg = vi.mocked(adapters.exec.spawn).mock.calls[0]![0].env ?? {};
      const pathKey = Object.keys(envArg).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
      expect(envArg[pathKey]?.split(windows ? ';' : ':').slice(0, 3)).toEqual([
        `${process.cwd()}${sep}.${sep}tools`,
        '/abs/bin',
        process.cwd(),
      ]);
    });

    it('anchors relative and empty inherited PATH entries when Git runs in the repository', async () => {
      const adapters = createMockAdapters();
      const windows = process.platform === 'win32';
      const sep = windows ? '\\' : '/';
      const delimiter = windows ? ';' : ':';
      const runner = new CliRunner(adapters);
      const path = [`.${sep}tools`, '', '/abs/bin'].join(delimiter);

      await runner.run({ type: 'bare', gitDir: '/repo.git' }, ['log'], { env: { PATH: path } });
      await runner.run({ type: 'bare', gitDir: 'repo.git' }, ['log'], { env: { PATH: path } });

      const calls = vi.mocked(adapters.exec.spawn).mock.calls;
      const pathOf = (index: number): string | undefined => {
        const env = calls[index]![0].env ?? {};
        return env[Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'PATH'];
      };
      expect(pathOf(0)?.split(delimiter)).toEqual([
        `${process.cwd()}${sep}.${sep}tools`,
        process.cwd(),
        '/abs/bin',
      ]);
      // Without a repository cwd the search already starts in the caller's directory.
      expect(pathOf(1)).toBe(path);
    });

    it('replaces an inherited Windows PATH key of another case and anchors its entries', async () => {
      const adapters = createMockAdapters();
      const platform = Object.getOwnPropertyDescriptor(process, 'platform');
      Object.defineProperty(process, 'platform', { value: 'win32' });
      try {
        // The configured env names the inherited variable in another case: one key is left.
        const runner = new CliRunner(adapters, {
          inheritEnv: { add: [PATH_KEY] },
          env: {
            [PATH_KEY === 'Path' ? 'PATH' : 'Path']: '"C:\\Program Files\\Git\\cmd";local;C:\\bin',
          },
        });
        await runner.run({ type: 'bare', gitDir: 'C:\\repo.git' }, ['log']);
      } finally {
        if (platform) {
          Object.defineProperty(process, 'platform', platform);
        }
      }

      const env = vi.mocked(adapters.exec.spawn).mock.calls[0]![0].env ?? {};
      const variants = Object.keys(env).filter((key) => key.toLowerCase() === 'path');
      expect(variants).toEqual([PATH_KEY === 'Path' ? 'PATH' : 'Path']);
      for (const key of variants) {
        for (const entry of env[key]?.split(';') ?? []) {
          expect(entry === '' || ROOTED_WINDOWS_ENTRY.test(entry), `${key}: ${entry}`).toBe(true);
        }
      }
      expect(Object.values(env).join(';')).toContain(`${process.cwd()}\\local`);
    });

    it('lets an open-time Windows env replace every case variant of the context env', async () => {
      const adapters = createMockAdapters();
      const platform = Object.getOwnPropertyDescriptor(process, 'platform');
      Object.defineProperty(process, 'platform', { value: 'win32' });
      try {
        const runner = new CliRunner(adapters, {
          env: { TG_CASE_VAR: 'context-upper', ['Tg_Case_Var']: 'context-mixed' },
        }).withOptions({ env: { TG_CASE_VAR: 'open' } });
        await runner.run({ type: 'bare', gitDir: 'C:\\repo.git' }, ['log']);
      } finally {
        if (platform) {
          Object.defineProperty(process, 'platform', platform);
        }
      }

      const env = vi.mocked(adapters.exec.spawn).mock.calls[0]![0].env ?? {};
      const variants = Object.keys(env).filter((key) => key.toLowerCase() === 'tg_case_var');
      expect(variants.map((key) => [key, env[key]])).toEqual([['TG_CASE_VAR', 'open']]);
    });

    it('keeps a __proto__ variable of the context env as a variable', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        env: JSON.parse('{"__proto__": "kept", "TG_AFTER": "1"}') as Record<string, string>,
      });
      await runner.run({ type: 'global' }, ['version']);

      const env = vi.mocked(adapters.exec.spawn).mock.calls[0]![0].env ?? {};
      expect(Object.getPrototypeOf(env)).toBe(Object.prototype);
      expect(Object.getOwnPropertyDescriptor(env, '__proto__')?.value).toBe('kept');
      expect(env.TG_AFTER).toBe('1');
    });

    it('should merge options with withOptions()', async () => {
      const adapters = createMockAdapters();
      const baseRunner = new CliRunner(adapters, {
        env: { BASE_VAR: 'base' },
        pathPrefix: ['/base/bin'],
      });

      const derivedRunner = baseRunner.withOptions({
        env: { DERIVED_VAR: 'derived' },
        pathPrefix: ['/derived/bin'],
        home: '/derived/home',
      });

      await derivedRunner.run({ type: 'global' }, ['version']);

      const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const envArg = spawnCall[0].env;

      // Should have both base and derived env vars
      expect(envArg.BASE_VAR).toBe('base');
      expect(envArg.DERIVED_VAR).toBe('derived');

      // Should have home override
      expect(envArg.HOME).toBe('/derived/home');

      // Should have both path prefixes
      expect(envArg.PATH).toContain('/base/bin');
      expect(envArg.PATH).toContain('/derived/bin');
    });

    it('should allow derived env to override base env', async () => {
      const adapters = createMockAdapters();
      const baseRunner = new CliRunner(adapters, { env: { SHARED_VAR: 'base' } });
      const derivedRunner = baseRunner.withOptions({ env: { SHARED_VAR: 'derived' } });

      await derivedRunner.run({ type: 'global' }, ['version']);

      const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(spawnCall[0].env.SHARED_VAR).toBe('derived');
    });

    it('should keep Git messages untranslated unless localizedMessages is set', async () => {
      const lastEnv = async (runner: CliRunner, adapters: RuntimeAdapters) => {
        await runner.run({ type: 'global' }, ['version']);
        const calls = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls;
        return calls[calls.length - 1]![0].env as Record<string, string>;
      };
      const own = { GIT_TEXTDOMAINDIR: '/own/locale' };

      const defaults = createMockAdapters();
      const textDomainDir = (await lastEnv(new CliRunner(defaults, { env: own }), defaults))
        .GIT_TEXTDOMAINDIR;
      // A path below the runtime's executable file, which cannot be a directory.
      expect(textDomainDir).toBe(`${process.execPath}/type-git-untranslated`);

      const localized = createMockAdapters();
      const base = new CliRunner(localized, { env: own, localizedMessages: true });
      expect((await lastEnv(base, localized)).GIT_TEXTDOMAINDIR).toBe('/own/locale');
      // A derived runner keeps the setting unless it sets its own.
      expect((await lastEnv(base.withOptions({}), localized)).GIT_TEXTDOMAINDIR).toBe(
        '/own/locale',
      );
      expect(
        (await lastEnv(base.withOptions({ localizedMessages: false }), localized))
          .GIT_TEXTDOMAINDIR,
      ).toBe(textDomainDir);
    });

    it('keeps internal probes untranslated also with localizedMessages', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        env: { GIT_TEXTDOMAINDIR: '/own/locale' },
        localizedMessages: true,
      });
      // Probes compare Git's English diagnostics, such as the depth conversion check.
      const probe = (runner as unknown as { probe: CliRunner['run'] }).probe.bind(runner);
      await probe({ type: 'global' }, ['version']);
      const calls = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls;
      expect(calls[calls.length - 1]![0].env.GIT_TEXTDOMAINDIR).toBe(
        `${process.execPath}/type-git-untranslated`,
      );
    });

    it('should apply the PATH prefix to the platform PATH key without orphaning it', async () => {
      // On Windows the PATH variable is commonly named `Path` and matched
      // case-insensitively, so the prefix logic must reuse that key. On other platforms
      // names are case-sensitive and the canonical `PATH` is always used.
      const pathKey = process.platform === 'win32' ? 'Path' : 'PATH';
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        // Disable allowlist inheritance so the only PATH key is the one provided below
        inheritEnv: false,
        env: { [pathKey]: '/inherited/bin' },
        pathPrefix: ['/custom/bin'],
      });

      await runner.run({ type: 'global' }, ['version']);

      const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const envArg = spawnCall[0].env;
      // The prefix is applied to the platform PATH key and the inherited value is retained
      expect(envArg[pathKey]).toContain('/custom/bin');
      expect(envArg[pathKey]).toContain('/inherited/bin');
    });

    it('should instruct the adapter not to inherit the parent environment', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);

      await runner.run({ type: 'global' }, ['version']);

      const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(spawnCall[0].inheritEnv).toBe(false);
    });

    it('should not forward sensitive parent env vars by default', async () => {
      const adapters = createMockAdapters();
      vi.stubEnv('TYPE_GIT_TEST_SECRET', 'super-secret');
      try {
        const runner = new CliRunner(adapters);

        await runner.run({ type: 'global' }, ['version']);

        const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
        expect(spawnCall[0].env.TYPE_GIT_TEST_SECRET).toBeUndefined();
        // But allowlisted vars such as PATH are still inherited
        expect(spawnCall[0].env[PATH_KEY]).toBeDefined();
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('should forward all parent env vars when inheritEnv is true', async () => {
      const adapters = createMockAdapters();
      vi.stubEnv('TYPE_GIT_TEST_SECRET', 'super-secret');
      try {
        const runner = new CliRunner(adapters, { inheritEnv: true });

        await runner.run({ type: 'global' }, ['version']);

        const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
        expect(spawnCall[0].env.TYPE_GIT_TEST_SECRET).toBe('super-secret');
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('should opt specific parent env vars back in via inheritEnv array', async () => {
      const adapters = createMockAdapters();
      vi.stubEnv('TYPE_GIT_TEST_OPT_IN', 'opt-in-value');
      vi.stubEnv('TYPE_GIT_TEST_SECRET', 'super-secret');
      try {
        const runner = new CliRunner(adapters, { inheritEnv: ['TYPE_GIT_TEST_OPT_IN'] });

        await runner.run({ type: 'global' }, ['version']);

        const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
        expect(spawnCall[0].env.TYPE_GIT_TEST_OPT_IN).toBe('opt-in-value');
        expect(spawnCall[0].env.TYPE_GIT_TEST_SECRET).toBeUndefined();
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('should propagate inheritEnv through withOptions()', async () => {
      const adapters = createMockAdapters();
      vi.stubEnv('TYPE_GIT_TEST_SECRET', 'super-secret');
      try {
        const baseRunner = new CliRunner(adapters, { inheritEnv: true });
        const derivedRunner = baseRunner.withOptions({ env: { EXTRA: 'x' } });

        await derivedRunner.run({ type: 'global' }, ['version']);

        const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
        expect(spawnCall[0].env.TYPE_GIT_TEST_SECRET).toBe('super-secret');
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  describe('credential helper', () => {
    it('should add credential.helper config when helper is specified', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        credential: { helper: 'store' },
      });

      await runner.run({ type: 'global' }, ['fetch']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          argv: ['git', '-c', 'credential.helper=store', 'fetch'],
        }),
        undefined,
      );
    });

    it('should add custom helper name to credential.helper config', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        credential: { helper: 'myapp' },
      });

      await runner.run({ type: 'worktree', workdir: '/repo' }, ['push']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          argv: ['git', '-c', 'credential.helper=myapp', '-C', '/repo', 'push'],
        }),
        undefined,
      );
    });

    it('should add helper binary path directory to PATH', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        credential: {
          helper: 'myapp',
          helperPath: '/custom/bin/git-credential-myapp',
        },
      });

      await runner.run({ type: 'global' }, ['fetch']);

      const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const envArg = spawnCall[0].env;
      expect(envArg.PATH).toContain('/custom/bin');
    });

    it('should handle Windows-style paths for helper binary', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        credential: {
          helper: 'myapp',
          helperPath: 'C:\\Program Files\\MyApp\\git-credential-myapp.exe',
        },
      });

      await runner.run({ type: 'global' }, ['fetch']);

      const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const envArg = spawnCall[0].env;
      expect(envArg.PATH).toContain('C:\\Program Files\\MyApp');
    });

    it('should pass credential config through withOptions()', async () => {
      const adapters = createMockAdapters();
      const baseRunner = new CliRunner(adapters);
      const derivedRunner = baseRunner.withOptions({
        credential: { helper: 'custom' },
      });

      await derivedRunner.run({ type: 'global' }, ['clone', 'url']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          argv: expect.arrayContaining(['-c', 'credential.helper=custom']),
        }),
        undefined,
      );
    });
  });

  describe('progress parsing', () => {
    it('should parse git progress from stderr', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const progressEvents: GitProgress[] = [];

      // Capture the onStderr handler
      let stderrHandler: ((chunk: string) => void) | undefined;
      (adapters.exec.spawn as ReturnType<typeof vi.fn>).mockImplementation(
        (_opts: unknown, handlers?: { onStderr?: (chunk: string) => void }) => {
          stderrHandler = handlers?.onStderr;
          // Simulate progress output
          if (stderrHandler) {
            stderrHandler('Counting objects: 50% (5/10)\r');
            stderrHandler('Counting objects: 100% (10/10), done.\n');
          }
          return { stdout: '', stderr: '', exitCode: 0, aborted: false };
        },
      );

      await runner.run({ type: 'global' }, ['fetch'], {
        onProgress: (p: GitProgress) => progressEvents.push(p),
      });

      expect(progressEvents.length).toBeGreaterThan(0);
      expect(progressEvents[0]).toMatchObject({
        phase: 'Counting objects',
        current: 5,
        total: 10,
        percent: 50,
      });
    });

    it('should parse LFS progress from stderr', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const lfsProgressEvents: LfsProgress[] = [];

      (adapters.exec.spawn as ReturnType<typeof vi.fn>).mockImplementation(
        (_opts: unknown, handlers?: { onStderr?: (chunk: string) => void }) => {
          // Simulate LFS progress output with carriage returns
          if (handlers?.onStderr) {
            handlers.onStderr('Downloading LFS objects:  50% (1/2), 1.5 MB | 500 KB/s\r');
            handlers.onStderr('Downloading LFS objects: 100% (2/2), 3.0 MB | 1.0 MB/s\n');
          }
          return { stdout: '', stderr: '', exitCode: 0, aborted: false };
        },
      );

      await runner.run({ type: 'global' }, ['lfs', 'pull'], {
        onLfsProgress: (p: LfsProgress) => lfsProgressEvents.push(p),
      });

      expect(lfsProgressEvents.length).toBeGreaterThan(0);
      expect(lfsProgressEvents[0]).toMatchObject({
        direction: 'download',
        percent: 50,
        filesCompleted: 1,
        filesTotal: 2,
      });
    });

    it('should handle carriage return updates in LFS progress', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const lfsProgressEvents: LfsProgress[] = [];

      (adapters.exec.spawn as ReturnType<typeof vi.fn>).mockImplementation(
        (_opts: unknown, handlers?: { onStderr?: (chunk: string) => void }) => {
          // Simulate LFS progress with multiple CR updates in single chunk
          if (handlers?.onStderr) {
            handlers.onStderr(
              'Downloading LFS objects:  25% (1/4), 1 MB | 500 KB/s\r' +
                'Downloading LFS objects:  50% (2/4), 2 MB | 600 KB/s\r' +
                'Downloading LFS objects:  75% (3/4), 3 MB | 700 KB/s\r',
            );
          }
          return { stdout: '', stderr: '', exitCode: 0, aborted: false };
        },
      );

      await runner.run({ type: 'global' }, ['lfs', 'pull'], {
        onLfsProgress: (p: LfsProgress) => lfsProgressEvents.push(p),
      });

      // Should have parsed multiple progress events from CR-separated lines
      expect(lfsProgressEvents.length).toBe(3);
      expect(lfsProgressEvents[0]?.percent).toBe(25);
      expect(lfsProgressEvents[1]?.percent).toBe(50);
      expect(lfsProgressEvents[2]?.percent).toBe(75);
    });

    it('reads the LFS progress meter that git lfs prints to stdout', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const lfsProgressEvents: LfsProgress[] = [];
      const gitProgress: unknown[] = [];

      (adapters.exec.spawn as ReturnType<typeof vi.fn>).mockImplementation(
        (_opts: unknown, handlers?: { onStdout?: (chunk: string) => void }) => {
          // `git lfs fetch/pull/push/checkout` write the meter to stdout, ending without a newline.
          handlers?.onStdout?.('Uploading LFS objects:  50% (1/2), 1.5 MB | 0 B/s\r');
          handlers?.onStdout?.('Uploading LFS objects: 100% (2/2), 1.8 MB | 0 B/s, done.');
          return { stdout: '', stderr: '', exitCode: 0, aborted: false };
        },
      );

      await runner.run({ type: 'global' }, ['lfs', 'push', 'origin', '--all'], {
        onLfsProgress: (p: LfsProgress) => lfsProgressEvents.push(p),
        onProgress: (p) => gitProgress.push(p),
      });

      expect(lfsProgressEvents).toMatchObject([
        { direction: 'upload', filesCompleted: 1, filesTotal: 2, bytesSoFar: 1_500_000 },
        { direction: 'upload', filesCompleted: 2, filesTotal: 2, bytesSoFar: 1_800_000 },
      ]);
      // stdout is data for other commands, so the Git progress parser never reads it.
      expect(gitProgress).toEqual([]);
    });

    it('does not scan stdout without an LFS progress callback', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);
      const spawn = adapters.exec.spawn as ReturnType<typeof vi.fn>;
      spawn.mockResolvedValue({ stdout: '', stderr: '', exitCode: 0, aborted: false });

      await runner.run({ type: 'global' }, ['fetch'], { onProgress: () => undefined });

      expect(spawn.mock.calls[0]?.[1]).not.toHaveProperty('onStdout');
    });
  });

  describe('audit mode', () => {
    it('should emit start and end audit events', async () => {
      const adapters = createMockAdapters({ stdout: 'output', exitCode: 0 });
      const auditEvents: AuditEvent[] = [];
      const runner = new CliRunner(adapters, {
        audit: {
          onAudit: (event: AuditEvent) => auditEvents.push(event),
        },
      });

      await runner.run({ type: 'global' }, ['version']);

      expect(auditEvents.length).toBe(2);

      // Start event
      const [firstEvent, secondEvent] = auditEvents;
      expect(firstEvent?.type).toBe('start');
      if (firstEvent?.type === 'start') {
        expect(firstEvent?.argv).toEqual(['git', 'version']);
        expect(firstEvent?.context).toEqual({ type: 'global' });
        expect(firstEvent?.timestamp).toBeGreaterThan(0);
      }

      // End event
      expect(secondEvent?.type).toBe('end');
      if (secondEvent?.type === 'end') {
        expect(secondEvent?.argv).toEqual(['git', 'version']);
        expect(secondEvent?.context).toEqual({ type: 'global' });
        expect(secondEvent?.stdout).toBe('output');
        expect(secondEvent?.stderr).toBe('');
        expect(secondEvent?.exitCode).toBe(0);
        expect(secondEvent?.aborted).toBe(false);
        expect(secondEvent?.duration).toBeGreaterThanOrEqual(0);
      }
    });

    it('reports the target fixed at start even when the caller or a callback edits it', async () => {
      const adapters = createMockAdapters();
      const context = { type: 'worktree' as const, workdir: '/repo-a' };
      const spawn = adapters.exec.spawn as ReturnType<typeof vi.fn>;
      spawn.mockImplementation(async () => {
        context.workdir = '/repo-b';
        return { stdout: '', stderr: '', exitCode: 0, aborted: false };
      });
      const auditEvents: AuditEvent[] = [];
      const runner = new CliRunner(adapters, {
        audit: {
          onAudit: (event: AuditEvent) => {
            auditEvents.push(event);
            if (event.type === 'start' && event.context.type === 'worktree') {
              event.context.workdir = '<redacted>';
            }
          },
        },
      });

      await runner.run(context, ['status']);

      expect(spawn.mock.calls[0]?.[0].argv).toContain('/repo-a');
      expect(auditEvents.map((event) => event.context)).toEqual([
        { type: 'worktree', workdir: '<redacted>' },
        { type: 'worktree', workdir: '/repo-a' },
      ]);
    });

    it('should include worktree context in audit events', async () => {
      const adapters = createMockAdapters();
      const auditEvents: AuditEvent[] = [];
      const runner = new CliRunner(adapters, {
        audit: {
          onAudit: (event: AuditEvent) => auditEvents.push(event),
        },
      });

      await runner.run({ type: 'worktree', workdir: '/repo' }, ['status']);

      const [firstEvent] = auditEvents;
      expect(firstEvent?.context).toEqual({ type: 'worktree', workdir: '/repo' });
      if (firstEvent?.type === 'start') {
        expect(firstEvent?.argv).toEqual(['git', '-C', '/repo', 'status']);
      }
    });

    it('should emit end event with error info on failure', async () => {
      const adapters = createMockAdapters({
        stderr: 'fatal: not a git repository',
        exitCode: 128,
      });
      const auditEvents: AuditEvent[] = [];
      const runner = new CliRunner(adapters, {
        audit: {
          onAudit: (event: AuditEvent) => auditEvents.push(event),
        },
      });

      await runner.run({ type: 'global' }, ['status']);

      const [, secondEvent] = auditEvents;
      expect(secondEvent?.type).toBe('end');
      if (secondEvent?.type === 'end') {
        expect(secondEvent?.exitCode).toBe(128);
        expect(secondEvent?.stderr).toBe('fatal: not a git repository');
      }
    });

    it('should set GIT_TRACE=1 when onTrace callback is provided', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        audit: {
          onTrace: () => {
            // No-op callback for testing environment setup
          },
        },
      });

      await runner.run({ type: 'global' }, ['version']);

      expect(adapters.exec.spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          env: expect.objectContaining({
            GIT_TRACE: '1',
          }),
        }),
        expect.objectContaining({
          onStderr: expect.any(Function),
        }),
      );
    });

    it('should emit trace events for GIT_TRACE output', async () => {
      const adapters = createMockAdapters();
      const traceEvents: TraceEvent[] = [];
      const runner = new CliRunner(adapters, {
        audit: {
          onTrace: (trace: TraceEvent) => traceEvents.push(trace),
        },
      });

      // Simulate GIT_TRACE output
      (adapters.exec.spawn as ReturnType<typeof vi.fn>).mockImplementation(
        (_opts: unknown, handlers?: { onStderr?: (chunk: string) => void }) => {
          if (handlers?.onStderr) {
            handlers.onStderr(
              '12:34:56.789012 git.c:439               trace: built-in: git status\n',
            );
            handlers.onStderr(
              '12:34:56.790123 run-command.c:123       trace: run_command: ls-files\n',
            );
          }
          return { stdout: '', stderr: '', exitCode: 0, aborted: false };
        },
      );

      await runner.run({ type: 'global' }, ['status']);

      expect(traceEvents.length).toBe(2);
      const [firstTrace, secondTrace] = traceEvents;
      expect(firstTrace?.line).toContain('trace: built-in: git status');
      expect(secondTrace?.line).toContain('trace: run_command: ls-files');
      expect(firstTrace?.timestamp).toBeGreaterThan(0);
    });

    it('should propagate audit config through withOptions()', async () => {
      const adapters = createMockAdapters();
      const auditEvents: AuditEvent[] = [];
      const baseRunner = new CliRunner(adapters, {
        audit: {
          onAudit: (event: AuditEvent) => auditEvents.push(event),
        },
      });

      const derivedRunner = baseRunner.withOptions({
        env: { CUSTOM_VAR: 'value' },
      });

      await derivedRunner.run({ type: 'global' }, ['version']);

      expect(auditEvents.length).toBe(2);
      const [firstEvent, secondEvent] = auditEvents;
      expect(firstEvent?.type).toBe('start');
      expect(secondEvent?.type).toBe('end');
    });

    it('should not emit audit events when audit is not configured', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters);

      // This should not throw and should complete normally
      const result = await runner.run({ type: 'global' }, ['version']);

      expect(result.exitCode).toBe(0);
    });

    it('should not set GIT_TRACE when only onAudit is provided', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        audit: {
          onAudit: () => {
            // No-op callback for testing environment setup
          },
        },
      });

      await runner.run({ type: 'global' }, ['version']);

      const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(spawnCall[0].env.GIT_TRACE).toBeUndefined();
    });

    it('should emit end event even when spawn throws an exception', async () => {
      const adapters = createMockAdapters();
      (adapters.exec.spawn as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Spawn failed: command not found'),
      );

      const auditEvents: AuditEvent[] = [];
      const runner = new CliRunner(adapters, {
        audit: {
          onAudit: (event: AuditEvent) => auditEvents.push(event),
        },
      });

      await expect(runner.run({ type: 'global' }, ['version'])).rejects.toThrow('Spawn failed');

      expect(auditEvents.length).toBe(2);
      const [firstEvent, secondEvent] = auditEvents;
      expect(firstEvent?.type).toBe('start');
      expect(secondEvent?.type).toBe('end');

      if (secondEvent?.type === 'end') {
        expect(secondEvent?.exitCode).toBe(-1);
        expect(secondEvent?.stderr).toBe('Spawn failed: command not found');
        expect(secondEvent?.duration).toBeGreaterThanOrEqual(0);
      }
    });

    it('should derive aborted flag from signal when spawn throws', async () => {
      const adapters = createMockAdapters();

      const auditEvents: AuditEvent[] = [];
      const runner = new CliRunner(adapters, {
        audit: {
          onAudit: (event: AuditEvent) => auditEvents.push(event),
        },
      });

      const controller = new AbortController();
      (adapters.exec.spawn as ReturnType<typeof vi.fn>).mockImplementation(() => {
        controller.abort();
        throw new Error('Aborted');
      });

      await expect(
        runner.run({ type: 'global' }, ['clone', 'url'], { signal: controller.signal }),
      ).rejects.toThrow('Aborted');

      const [, secondEvent] = auditEvents;
      expect(secondEvent?.type).toBe('end');
      if (secondEvent?.type === 'end') {
        expect(secondEvent?.aborted).toBe(true);
      }
    });

    it('should not override user-provided GIT_TRACE value', async () => {
      const adapters = createMockAdapters();
      const runner = new CliRunner(adapters, {
        env: { GIT_TRACE: '2' },
        audit: {
          onTrace: () => {
            // No-op callback for testing
          },
        },
      });

      await runner.run({ type: 'global' }, ['version']);

      const spawnCall = (adapters.exec.spawn as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(spawnCall[0].env.GIT_TRACE).toBe('2');
    });

    it('should warn when GIT_TRACE is disabled but onTrace is provided', async () => {
      const adapters = createMockAdapters();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
        // Suppress console output during test
      });

      const runner = new CliRunner(adapters, {
        env: { GIT_TRACE: '0' },
        audit: {
          onTrace: () => {
            // No-op callback for testing
          },
        },
      });

      await runner.run({ type: 'global' }, ['version']);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('onTrace callback provided but GIT_TRACE is disabled'),
      );

      warnSpy.mockRestore();
    });

    it('should warn when GIT_TRACE is empty string but onTrace is provided', async () => {
      const adapters = createMockAdapters();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
        // Suppress console output during test
      });

      const runner = new CliRunner(adapters, {
        env: { GIT_TRACE: '' },
        audit: {
          onTrace: () => {
            // No-op callback for testing
          },
        },
      });

      await runner.run({ type: 'global' }, ['version']);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('onTrace callback provided but GIT_TRACE is disabled'),
      );

      warnSpy.mockRestore();
    });

    it('should not parse non-trace lines as trace events (stricter regex)', async () => {
      const adapters = createMockAdapters();
      const traceEvents: TraceEvent[] = [];
      const progressEvents: GitProgress[] = [];
      const runner = new CliRunner(adapters, {
        audit: {
          onTrace: (trace: TraceEvent) => traceEvents.push(trace),
        },
      });

      // Simulate stderr output that looks like a timestamp but isn't trace output
      (adapters.exec.spawn as ReturnType<typeof vi.fn>).mockImplementation(
        (_opts: unknown, handlers?: { onStderr?: (chunk: string) => void }) => {
          if (handlers?.onStderr) {
            // This matches old regex but not new stricter regex
            handlers.onStderr('12:34:56.789012 some random message\n');
            // This matches the stricter regex (has trace: prefix)
            handlers.onStderr('12:34:56.789012 trace: actual trace output\n');
            // This matches the stricter regex (has .c: pattern)
            handlers.onStderr('12:34:56.789012 git.c:123 another trace\n');
          }
          return { stdout: '', stderr: '', exitCode: 0, aborted: false };
        },
      );

      await runner.run({ type: 'global' }, ['status'], {
        onProgress: (p: GitProgress) => progressEvents.push(p),
      });

      // Only the actual trace lines should be captured (not the random message)
      expect(traceEvents.length).toBe(2);
      const [firstTrace, secondTrace] = traceEvents;
      expect(firstTrace?.line).toContain('trace: actual trace');
      expect(secondTrace?.line).toContain('git.c:123');
    });
  });
});

describe('selected Git executable ABI', () => {
  it('rejects 64-bit size_t input when the selected Git reports 32-bit size_t', async () => {
    const adapters = createMockAdapters({ stdout: 'sizeof-long: 4\nsizeof-size_t: 4\n' });
    const runner = new CliRunner(adapters, { gitBinary: 'git32' });
    await expect(
      new StrictCommandRunner(runner).runCommand(
        { type: 'global' },
        'backfill',
        [['--min-batch-size', 4294967296]],
        true,
      ),
    ).rejects.toThrow('invalid integer');
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({ argv: ['git32', 'version', '--build-options'] }),
      undefined,
    );
  });
  it('uses selected 64-bit size_t even when its C long is 32-bit', async () => {
    const adapters = createMockAdapters({ stdout: 'sizeof-long: 4\nsizeof-size_t: 8\n' });
    const runner = new CliRunner(adapters, { gitBinary: '/opt/git64' });
    await new StrictCommandRunner(runner).runCommand(
      { type: 'worktree', workdir: '/repo' },
      'backfill',
      [['--min-batch-size', 4294967296]],
      true,
      { env: { PATH: '/selected' } },
    );
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(2);
    expect(adapters.exec.spawn).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        argv: ['/opt/git64', '-C', '/repo', 'version', '--build-options'],
        cwd: '/repo',
        env: expect.objectContaining({ PATH: '/selected' }),
      }),
      undefined,
    );
    expect(adapters.exec.spawn).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        argv: ['/opt/git64', '-C', '/repo', 'backfill', '--min-batch-size=4294967296'],
        cwd: '/repo',
        env: expect.objectContaining({ PATH: '/selected' }),
      }),
      undefined,
    );
  });
  it('fails explicitly rather than guessing when Git omits its widths', async () => {
    const adapters = createMockAdapters({ stdout: 'git version custom\n' });
    const runner = new CliRunner(adapters);
    await expect(
      new StrictCommandRunner(runner).runCommand(
        { type: 'bare', gitDir: '/repo.git' },
        'backfill',
        [['--min-batch-size', 4294967296]],
        true,
      ),
    ).rejects.toThrow('Cannot determine integer widths');
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
  });
  it('returns cancellation without running an ABI-dependent command', async () => {
    const adapters = createMockAdapters();
    const runner = new CliRunner(adapters);
    const abort = new AbortController();
    abort.abort();
    const result = await new StrictCommandRunner(runner).runCommand(
      { type: 'global' },
      'backfill',
      [['--min-batch-size', 1]],
      undefined,
      { signal: abort.signal },
    );
    expect(result.aborted).toBe(true);
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });
});

describe('ABI-independent command preflight', () => {
  it('rejects unsigned multiplication overflow without spawning any Git process', async () => {
    const adapters = createMockAdapters();
    const runner = new CliRunner(adapters);
    await expect(
      new StrictCommandRunner(runner).runCommand(
        { type: 'global' },
        'backfill',
        [['--min-batch-size', '-1k']],
        true,
      ),
    ).rejects.toThrow('invalid integer');
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });
  it('rejects malformed tokens alongside an ABI-dependent value without probing', async () => {
    const adapters = createMockAdapters();
    const runner = new CliRunner(adapters);
    await expect(
      new StrictCommandRunner(runner).runCommand(
        { type: 'global' },
        'backfill',
        [['--min-batch-size', 4294967296], ['--not-a-real-option']],
        true,
      ),
    ).rejects.toThrow();
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });
  it('executes ABI-independent valid input without requiring build metadata', async () => {
    const adapters = createMockAdapters({ stdout: 'command output' });
    const runner = new CliRunner(adapters, { gitBinary: 'selected-git' });
    const result = await new StrictCommandRunner(runner).runCommand(
      { type: 'global' },
      'backfill',
      [['--min-batch-size', 1]],
      true,
    );
    expect(result.stdout).toBe('command output');
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({ argv: ['selected-git', 'backfill', '--min-batch-size=1'] }),
      undefined,
    );
  });
});

describe('selected Git ABI for object-filter bounds', () => {
  it('returns binary-profile cancellation without executing the command', async () => {
    const adapters = createMockAdapters({ exitCode: -1, aborted: true });
    const result = await new StrictCommandRunner(new CliRunner(adapters)).runCommand(
      { type: 'global' },
      'clone',
      [['--filter', 'blob:limit=0b10'], ['-h']],
      false,
    );
    expect(result.aborted).toBe(true);
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
  });
  it('fails missing byte output capability before probing the binary profile', async () => {
    const adapters = createMockAdapters();
    await expect(
      new StrictCommandRunner(new CliRunner(adapters)).runCommand(
        { type: 'global' },
        'clone',
        [['--filter', 'blob:limit=0b10'], ['-h']],
        false,
        { stdout: 'bytes' },
      ),
    ).rejects.toThrow('binary stdout');
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });
  it.each([
    true,
    false,
    undefined,
  ])('observes binary syntax instead of guessing from the OS (%s)', async (supported) => {
    const adapters = createMockAdapters({ stdout: 'executed' });
    vi.mocked(adapters.exec.spawn).mockImplementation(async ({ argv }) =>
      argv.includes('--filter=blob:limit=0b1')
        ? {
            exitCode: supported === true ? 129 : 128,
            stdout: '',
            stderr:
              supported === true
                ? 'usage: git clone'
                : supported === false
                  ? 'fatal: invalid filter-spec'
                  : 'unrecognized frontend',
            aborted: false,
          }
        : { exitCode: 0, stdout: 'executed', stderr: '', aborted: false },
    );
    const result = new StrictCommandRunner(new CliRunner(adapters)).runCommand(
      { type: 'global' },
      'clone',
      [['--filter', 'blob:limit=0b10'], ['-h']],
      false,
    );
    if (supported === false) {
      await expect(result).rejects.toThrow('invalid object-filter');
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
    } else {
      await expect(result).resolves.toMatchObject({ exitCode: 0 });
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(2);
    }
  });
  it.each([0, 129])('runs a binary-syntax value after a probe that exits %i', async (exitCode) => {
    // Git 2.56 exits 0 on a directly requested -h; older Git exits 129. The outcome matches
    // native fallback here; reachedHelp's own tests and the installed-executable checks in
    // object-filter-*-profile.test.ts are what tell the two exit statuses apart.
    const adapters = createMockAdapters();
    vi.mocked(adapters.exec.spawn).mockImplementation(async ({ argv }) =>
      argv.includes('--width=2147483648')
        ? {
            exitCode: 129,
            stdout: 'usage: git column',
            stderr: 'error: value not in range',
            aborted: false,
          }
        : argv.includes('--filter=blob:limit=0b1')
          ? { exitCode, stdout: 'usage: git clone', stderr: '', aborted: false }
          : { exitCode: 0, stdout: 'executed', stderr: '', aborted: false },
    );
    const runner = new StrictCommandRunner(new CliRunner(adapters));
    await expect(
      runner.runCommand({ type: 'global' }, 'column', [['--width', '0b10'], ['-h']], false),
    ).resolves.toMatchObject({ exitCode: 0 });
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(3);
  });
  it('rejects width text from a failed object-filter ABI probe', async () => {
    const adapters = createMockAdapters({
      exitCode: 1,
      stdout: 'sizeof-long: 8\nsizeof-size_t: 8\n',
    });
    await expect(
      new StrictCommandRunner(new CliRunner(adapters)).runCommand(
        { type: 'global' },
        'clone',
        [['--filter', 'blob:limit=4294967296'], ['-h']],
        false,
      ),
    ).rejects.toThrow('Cannot determine integer widths');
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
  });
  it.each([
    4, 8,
  ])('validates the reported C long width (%i bytes) before executing', async (bytes) => {
    const adapters = createMockAdapters({ stdout: `sizeof-long: ${bytes}\nsizeof-size_t: 8\n` });
    const runner = new CliRunner(adapters, { gitBinary: 'selected-filter-git' });
    const result = new StrictCommandRunner(runner).runCommand(
      { type: 'global' },
      'clone',
      [['--filter', 'blob:limit=4294967296'], ['-h']],
      false,
    );
    if (bytes === 4) {
      await expect(result).rejects.toThrow('invalid object-filter');
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
    } else {
      await expect(result).resolves.toMatchObject({ exitCode: 0 });
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(2);
    }
    expect(adapters.exec.spawn).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ argv: ['selected-filter-git', 'version', '--build-options'] }),
      undefined,
    );
  });
});

describe('selected Git ABI for shortlog wrapping', () => {
  it('probes and accepts unsigned-long32 wrap negation from the selected Git', async () => {
    const adapters = createMockAdapters({ stdout: 'sizeof-long: 4\nsizeof-size_t: 8\n' });
    const runner = new CliRunner(adapters, { gitBinary: 'selected-git32-long' });
    await new StrictCommandRunner(runner).runCommand(
      { type: 'worktree', workdir: '/repo' },
      'shortlog',
      [['-w', '-4294967295,0,0'], { operand: 'HEAD' }],
      true,
    );
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(2);
    expect(adapters.exec.spawn).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        argv: ['selected-git32-long', '-C', '/repo', 'version', '--build-options'],
      }),
      undefined,
    );
    expect(adapters.exec.spawn).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        argv: ['selected-git32-long', '-C', '/repo', 'shortlog', '-w-4294967295,0,0', 'HEAD'],
      }),
      undefined,
    );
  });
  it('rejects that same value when the selected Git reports unsigned-long64', async () => {
    const adapters = createMockAdapters({ stdout: 'sizeof-long: 8\nsizeof-size_t: 8\n' });
    const runner = new CliRunner(adapters, { gitBinary: 'selected-git64-long' });
    await expect(
      new StrictCommandRunner(runner).runCommand(
        { type: 'global' },
        'shortlog',
        [['-w', '-4294967295,0,0'], { operand: 'HEAD' }],
        true,
      ),
    ).rejects.toThrow('invalid shortlog-wrap');
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({ argv: ['selected-git64-long', 'version', '--build-options'] }),
      undefined,
    );
  });
});

describe('selected native structured integer parsers', () => {
  it('uses selected C long for unsigned pack storage, independently of size_t', async () => {
    const adapters = createMockAdapters({ stdout: 'sizeof-long: 4\nsizeof-size_t: 8\n' });
    await expect(
      new StrictCommandRunner(new CliRunner(adapters, { gitBinary: 'selected-git' })).runCommand(
        { type: 'worktree', workdir: '/repo' },
        'pack-objects',
        [['--max-pack-size', '4294967296'], ['-h']],
        true,
        { env: { PATH: '/selected' } },
      ),
    ).rejects.toThrow('invalid integer');
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
    expect(adapters.exec.spawn).toHaveBeenCalledWith(
      expect.objectContaining({
        argv: ['selected-git', '-C', '/repo', 'version', '--build-options'],
        env: expect.objectContaining({ PATH: '/selected' }),
      }),
      undefined,
    );
  });
  it.each([
    true,
    false,
  ])('observes selected libc binary support for fixed-width integers (%s)', async (supported) => {
    const adapters = createMockAdapters();
    vi.mocked(adapters.exec.spawn).mockImplementation(async ({ argv }) =>
      argv.includes('--width=2147483648')
        ? {
            exitCode: 129,
            stdout: 'usage: git column',
            stderr: 'error: value not in range',
            aborted: false,
          }
        : {
            exitCode: argv.includes('--filter=blob:limit=0b1') ? (supported ? 129 : 128) : 0,
            stdout: '',
            stderr: argv.includes('--filter=blob:limit=0b1')
              ? supported
                ? 'usage: git clone'
                : 'fatal: invalid filter-spec'
              : '',
            aborted: false,
          },
    );
    const result = new StrictCommandRunner(new CliRunner(adapters)).runCommand(
      { type: 'global' },
      'column',
      [['--width', '0b10'], ['-h']],
      false,
    );
    if (supported) {
      await expect(result).resolves.toMatchObject({ exitCode: 0 });
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(3);
    } else {
      await expect(result).rejects.toThrow('invalid integer');
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(2);
    }
  });
});

describe('readonly selected integer-family probe', () => {
  it.each([
    'legacy',
    'bounded',
    'unknown',
  ] as const)('preserves selected context and profile outcome (%s)', async (profile) => {
    const adapters = createMockAdapters();
    vi.mocked(adapters.exec.spawn).mockImplementation(async ({ argv }) =>
      argv.includes('--width=2147483648')
        ? {
            exitCode: profile === 'unknown' ? 1 : 129,
            stdout: profile === 'legacy' ? 'usage: git column' : '',
            stderr:
              profile === 'bounded'
                ? 'error: value not in range'
                : profile === 'unknown'
                  ? 'frontend unavailable'
                  : '',
            aborted: false,
          }
        : { exitCode: 129, stdout: 'usage: git column', stderr: '', aborted: false },
    );
    const result = new StrictCommandRunner(
      new CliRunner(adapters, { gitBinary: 'selected-git' }),
    ).runCommand(
      { type: 'worktree', workdir: '/repo' },
      'column',
      [['--width', '4294967297'], ['-h']],
      true,
      { env: { PATH: '/selected' } },
    );
    if (profile === 'bounded') {
      await expect(result).rejects.toThrow('invalid integer');
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
    } else {
      await expect(result).resolves.toMatchObject({ exitCode: 129 });
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(2);
    }
    for (const [options] of vi.mocked(adapters.exec.spawn).mock.calls) {
      expect(options.argv.slice(0, 3)).toEqual(['selected-git', '-C', '/repo']);
      expect(options.env).toMatchObject({ PATH: '/selected' });
      expect(options.stdin).toBeUndefined();
    }
  });
  it('returns cancellation from the family probe without executing the requested command', async () => {
    const adapters = createMockAdapters({ aborted: true, exitCode: -1 });
    const result = await new StrictCommandRunner(new CliRunner(adapters)).runCommand(
      { type: 'global' },
      'column',
      [['--width', '2147483648'], ['-h']],
      false,
    );
    expect(result.aborted).toBe(true);
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
  });
  it('rejects a universally invalid spelling before family probes', async () => {
    const adapters = createMockAdapters();
    await expect(
      new StrictCommandRunner(new CliRunner(adapters)).runCommand(
        { type: 'global' },
        'column',
        [['--width', 'bad'], ['-h']],
        false,
      ),
    ).rejects.toThrow('invalid integer');
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });
});

describe('selected unsigned magnitude sign policy', () => {
  it.each([
    'accept',
    'reject',
    'unknown',
  ] as const)('uses the selected executable and per-call environment (%s)', async (policy) => {
    const adapters = createMockAdapters();
    vi.mocked(adapters.exec.spawn).mockImplementation(async ({ argv }) =>
      argv.includes('--max-pack-size=-0')
        ? {
            exitCode: policy === 'unknown' ? 1 : 129,
            stdout: policy === 'accept' ? 'usage: git pack-objects' : '',
            stderr:
              policy === 'reject'
                ? 'error: expects a non-negative integer value'
                : policy === 'unknown'
                  ? 'unrecognized frontend'
                  : '',
            aborted: false,
          }
        : { exitCode: 129, stdout: 'usage: git pack-objects', stderr: '', aborted: false },
    );
    const result = new StrictCommandRunner(
      new CliRunner(adapters, { gitBinary: 'selected-git' }),
    ).runCommand(
      { type: 'worktree', workdir: '/repo' },
      'pack-objects',
      [['--max-pack-size', '-0'], ['-h']],
      true,
      { env: { PATH: '/selected' } },
    );
    if (policy === 'reject') {
      await expect(result).rejects.toThrow('invalid integer');
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
    } else {
      await expect(result).resolves.toMatchObject({ exitCode: policy === 'unknown' ? 1 : 129 });
      expect(adapters.exec.spawn).toHaveBeenCalledTimes(2);
    }
    for (const [options] of vi.mocked(adapters.exec.spawn).mock.calls) {
      expect(options.argv.slice(0, 3)).toEqual(['selected-git', '-C', '/repo']);
      expect(options.env).toMatchObject({ PATH: '/selected' });
      expect(options.stdin).toBeUndefined();
    }
  });
  it('returns cancellation from the sign probe without executing the requested command', async () => {
    const adapters = createMockAdapters({ aborted: true, exitCode: -1 });
    const result = await new StrictCommandRunner(new CliRunner(adapters)).runCommand(
      { type: 'global' },
      'pack-objects',
      [['--max-pack-size', '-0'], ['-h']],
      false,
    );
    expect(result.aborted).toBe(true);
    expect(adapters.exec.spawn).toHaveBeenCalledTimes(1);
  });
  it('fails missing byte output capability before any sign probes', async () => {
    const adapters = createMockAdapters();
    await expect(
      new StrictCommandRunner(new CliRunner(adapters)).runCommand(
        { type: 'global' },
        'pack-objects',
        [['--max-pack-size', '-0'], ['-h']],
        false,
        { stdout: 'bytes' },
      ),
    ).rejects.toThrow('binary stdout');
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });
});

describe('convenience filter validation failure guard', () => {
  it('names the build that refuses a filter size of 4 GiB or more, without starting Git', async () => {
    const adapters = createMockAdapters();
    const runner = new CliRunner(adapters);
    for (const filter of ['blob:limit=4g', 'blob:limit=4294967296', 'tree:4294967296']) {
      await expect(
        runner.validateFilterOptions({ type: 'global' }, 'clone', { filter }),
        filter,
      ).rejects.toThrow(
        /supported Git filter grammar\. Git builds with a 64-bit C long accept this value, but one with a 32-bit C long/,
      );
    }
    await expect(
      runner.validateFetchOptions({ type: 'global' }, { filter: 'blob:limit=4g' }),
    ).rejects.toThrow('[fetch.filter-grammar]');
    await expect(
      runner.validateFilterOptions({ type: 'global' }, 'submoduleUpdate', {
        filter: 'tree:4294967296',
        init: true,
      }),
    ).rejects.toThrow('a 32-bit C long');
    await expect(
      runner.validateFilterOptions({ type: 'global' }, 'clone', { filter: 'blob:limit=3g' }),
    ).resolves.toBeUndefined();
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });

  it('refuses a filter size whose sign rule depends on the build, without starting Git', async () => {
    const adapters = createMockAdapters();
    await expect(
      new CliRunner(adapters).validateFilterOptions({ type: 'global' }, 'clone', {
        filter: 'blob:limit=-0',
      }),
    ).rejects.toThrow('supported Git filter grammar');
    expect(adapters.exec.spawn).not.toHaveBeenCalled();
  });
});

describe('error message from standard error', () => {
  it('skips GIT_TRACE lines and redacts URL user information', async () => {
    const adapters = createMockAdapters({
      exitCode: 1,
      stderr:
        "12:00:00.000000 git.c:460 trace: built-in: git -c 'http.extraHeader=A: B' x\n" +
        'Could not reach https://u:pw@h.test/r\n',
    });
    const runner = new CliRunner(adapters);
    await expect(runner.runOrThrow({ type: 'global' }, ['x'])).rejects.toThrow(
      'Could not reach https://***@h.test/r',
    );
  });

  it('skips the lines of a multi-line value that a GIT_TRACE line echoes', async () => {
    const adapters = createMockAdapters({
      exitCode: 1,
      stderr: "12:00:00.000000 git.c:460 trace: built-in: git commit -m 'a\n\nb S'\n",
    });
    const runner = new CliRunner(adapters);
    const error = await runner.runOrThrow({ type: 'global' }, ['x']).catch((e: unknown) => e);
    expect((error as Error).message).toBe('Git exited with code 1');
  });

  it('names the signal that stopped Git when stderr says nothing', async () => {
    const adapters = createMockAdapters({ exitCode: -1, signal: 'SIGKILL', stderr: '' });
    const runner = new CliRunner(adapters);
    const error = await runner.runOrThrow({ type: 'global' }, ['x']).catch((e: unknown) => e);
    expect((error as Error).message).toBe('Git was stopped by SIGKILL');
  });

  it('skips the ref lines a fetch prints before the reason (git pull)', async () => {
    const adapters = createMockAdapters({
      exitCode: 1,
      stderr:
        'From /tmp/bare\n * [new branch]      feature    -> origin/feature\n' +
        '   1a2b3c4..5d6e7f8  main       -> origin/main\n' +
        'There is no tracking information for the current branch.\n' +
        'Please specify which branch you want to merge with.\n',
    });
    const runner = new CliRunner(adapters);
    await expect(runner.runOrThrow({ type: 'global' }, ['pull'])).rejects.toThrow(
      /^There is no tracking information for the current branch\.$/,
    );
    // Only ref lines: the first is still the message.
    const only = createMockAdapters({ exitCode: 1, stderr: 'From /tmp/bare\n' });
    await expect(new CliRunner(only).runOrThrow({ type: 'global' }, ['pull'])).rejects.toThrow(
      /^From \/tmp\/bare$/,
    );
    // The notes after the ref lines are skipped too.
    const notes = createMockAdapters({
      exitCode: 1,
      stderr:
        'From /tmp/bare\n - [deleted]         (none)     -> origin/main\n' +
        '   (refs/remotes/origin/HEAD has become dangling)\n' +
        'Auto packing the repository in background for optimum performance.\n' +
        'See "git help gc" for manual housekeeping.\n' +
        'There is no tracking information for the current branch.\n',
    });
    await expect(new CliRunner(notes).runOrThrow({ type: 'global' }, ['pull'])).rejects.toThrow(
      /^There is no tracking information for the current branch\.$/,
    );
    // A rejected ref is the reason (a fetch that would not force a remote-tracking ref).
    const rejected = createMockAdapters({
      exitCode: 1,
      stderr:
        'From /tmp/bare\n ! [rejected]        feature    -> origin/feature  (non-fast-forward)\n',
    });
    await expect(new CliRunner(rejected).runOrThrow({ type: 'global' }, ['fetch'])).rejects.toThrow(
      /^! \[rejected\] +feature +-> origin\/feature +\(non-fast-forward\)$/,
    );
    // A pull that merged into a conflict prints the ref lines on stderr and CONFLICT on stdout.
    const conflict = createMockAdapters({
      exitCode: 1,
      stdout: 'Auto-merging f\nCONFLICT (content): Merge conflict in f\n',
      stderr: 'From /tmp/bare\n   1a2b3c4..5d6e7f8  main       -> origin/main\n',
    });
    await expect(new CliRunner(conflict).runOrThrow({ type: 'global' }, ['pull'])).rejects.toThrow(
      /^CONFLICT \(content\): Merge conflict in f$/,
    );
  });

  it('reads fatal: only from lines that are not trace lines', async () => {
    const adapters = createMockAdapters({
      exitCode: 1,
      stderr: "12:00:00.000000 git.c:460 trace: built-in: git commit -m 'fatal: S'\nerror: real\n",
    });
    const runner = new CliRunner(adapters);
    await expect(runner.runOrThrow({ type: 'global' }, ['x'])).rejects.toThrow(/^real$/);
  });
});

describe('CliRunner option shapes', () => {
  it('reads null pathPrefix, localizedMessages and configOverrides as unset', () => {
    const options = { pathPrefix: null, localizedMessages: null, configOverrides: null };
    const runner = new CliRunner(createMockAdapters(), options as never);
    expect(() => runner.withOptions(options as never)).not.toThrow();
  });

  it('refuses a configOverrides string', () => {
    expect(() => new CliRunner(createMockAdapters(), { configOverrides: 'a=b' } as never)).toThrow(
      new GitArgumentError('configOverrides must be an array of strings'),
    );
  });
});

describe('CliRunner GitError message: the reason Git prints around its first line', () => {
  async function messageOf(result: Partial<SpawnResult>, args = ['push']): Promise<string> {
    const runner = new CliRunner(createMockAdapters({ exitCode: 1, ...result }));
    const error = await runner.runOrThrow({ type: 'global' }, args).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return (error as GitError).message;
  }

  it('puts the reasons git-lfs prints before its closing transfer line first', async () => {
    // git-lfs 3.8.1: `lfs fetch` closes with `error: failed to fetch some objects from`, whose
    // reasons were dropped before; `lfs pull` prints the same lines without `error:`.
    const oid = 'e102cc048a84ab60402d04294d30bfd8a7d02fbec6dee1288d7025751975286b';
    const url = 'http://127.0.0.1:38537/r.git/info/lfs';
    expect(
      await messageOf({
        stderr:
          `Fetching reference refs/heads/main\n[${oid}] Object does not exist: [404] Object does not exist\n` +
          `error: failed to fetch some objects from '${url}'\n`,
      }),
    ).toBe(
      `[${oid}] Object does not exist: [404] Object does not exist\n` +
        `failed to fetch some objects from '${url}'`,
    );
    // The `error:` inside a batch failure is not the message, nor is the log notice.
    expect(
      await messageOf({
        stderr:
          'Fetching reference refs/heads/main\nbatch response: Fatal error: internal error for the check\n\n' +
          "Errors logged to '/w/.git/lfs/logs/20261228T171624.725948653.log'.\n" +
          'Use `git lfs logs last` to view the log.\n' +
          `error: failed to fetch some objects from '${url}'\n`,
      }),
    ).toBe(
      `batch response: Fatal error: internal error for the check\nfailed to fetch some objects from '${url}'`,
    );
    expect(
      await messageOf({
        stderr: `LFS: Get "http://127.0.0.1:1/obj/${oid}": EOF\nFailed to fetch some objects from '${url}'\n`,
      }),
    ).toBe(
      `LFS: Get "http://127.0.0.1:1/obj/${oid}": EOF\nFailed to fetch some objects from '${url}'`,
    );
    // Many objects: twenty reasons, then a count, then the closing line.
    const many = Array.from(
      { length: 25 },
      (_, i) => `[${String(i).padStart(64, '0')}] Not Found: [404] Not Found`,
    );
    expect(
      (
        await messageOf({
          stderr: `${many.join('\n')}\nFailed to fetch some objects from '${url}'\n`,
        })
      ).split('\n'),
    ).toEqual([
      ...many.slice(0, 20),
      '... and 5 more lines',
      `Failed to fetch some objects from '${url}'`,
    ]);
  });

  it('skips the lock API warning git-lfs prints before the reason a push failed', async () => {
    expect(
      await messageOf({
        stderr:
          'Remote "origin" does not support the Git LFS locking API. Consider disabling it with:\n' +
          '  $ git config lfs.http://127.0.0.1:1/none.locksverify false\n' +
          'batch response: Post "http://127.0.0.1:1/none/objects/batch": dial tcp 127.0.0.1:1: connect: connection refused\n',
      }),
    ).toBe(
      'batch response: Post "http://127.0.0.1:1/none/objects/batch": dial tcp 127.0.0.1:1: connect: connection refused',
    );
  });

  it('adds the refs a push rejected, and the remote lines when the remote refused', async () => {
    expect(
      await messageOf({
        stderr:
          'To /tmp/r.git\n ! [rejected]        main -> main (fetch first)\n' +
          " ! [rejected]        v1 -> v1 (already exists)\nerror: failed to push some refs to '/tmp/r.git'\n" +
          'hint: Updates were rejected because the remote contains work that you do not\n',
      }),
    ).toBe(
      "failed to push some refs to '/tmp/r.git': ! [rejected] main -> main (fetch first); " +
        '! [rejected] v1 -> v1 (already exists)',
    );
    expect(
      await messageOf({
        stderr:
          'remote: Resolving deltas: 100% (1/1)        \nremote: policy: no pushes today        \n' +
          'To /tmp/r.git\n ! [remote rejected] HEAD -> topic (pre-receive hook declined)\n' +
          "error: failed to push some refs to '/tmp/r.git'\n",
      }),
    ).toBe(
      "failed to push some refs to '/tmp/r.git': ! [remote rejected] HEAD -> topic " +
        '(pre-receive hook declined); remote: policy: no pushes today',
    );
    // A hook's `remote: error:` line is a reason, not the closing line, and the refs stay.
    expect(
      await messageOf({
        stderr:
          'remote: error: blocked by policy\n' +
          'To /tmp/r.git\n ! [remote rejected] HEAD -> topic (pre-receive hook declined)\n' +
          "error: failed to push some refs to '/tmp/r.git'\n",
      }),
    ).toBe(
      "failed to push some refs to '/tmp/r.git': ! [remote rejected] HEAD -> topic " +
        '(pre-receive hook declined); remote: error: blocked by policy',
    );
    // A hook's `remote: fatal:` line is a reason too, not Git's own `fatal:` line.
    expect(
      await messageOf({
        stderr:
          'remote: fatal: not really git\nremote: error: blocked by policy\n' +
          'To /tmp/r.git\n ! [remote rejected] main -> main (pre-receive hook declined)\n' +
          "error: failed to push some refs to '/tmp/r.git'\n",
      }),
    ).toBe(
      "failed to push some refs to '/tmp/r.git': ! [remote rejected] main -> main " +
        '(pre-receive hook declined); remote: fatal: not really git; remote: error: blocked by policy',
    );
    // Git's own `fatal:` line wins over a remote's, and a remote's is the message only alone.
    expect(
      await messageOf({
        stderr: 'remote: fatal: from the server\nfatal: the remote end hung up unexpectedly\n',
      }),
    ).toBe('the remote end hung up unexpectedly');
    expect(await messageOf({ stderr: 'remote: fatal: from the server\n' })).toBe('from the server');
    // At most 20 rejected refs, and the count of the rest.
    const refs = Array.from(
      { length: 23 },
      (_, i) => ` ! [rejected]        b${i} -> b${i} (fetch first)\n`,
    );
    const many = await messageOf({
      stderr: `To /tmp/r.git\n${refs.join('')}error: failed to push some refs to '/tmp/r.git'\n`,
    });
    expect(many).toContain('! [rejected] b19 -> b19 (fetch first); ... and 3 more lines');
    expect(many).not.toContain('b20 ->');
    // An atomic push names the first ref it could not update, before the ref lines.
    expect(
      await messageOf({
        stderr:
          'error: atomic push failed for ref refs/heads/main. status: 2\nTo /tmp/r.git\n' +
          ' ! [rejected]        main -> main (non-fast-forward)\n' +
          ' ! [rejected]        HEAD -> atom (atomic push failed)\n' +
          "error: failed to push some refs to '/tmp/r.git'\n",
      }),
    ).toBe(
      'atomic push failed for ref refs/heads/main. status: 2: ! [rejected] main -> main ' +
        '(non-fast-forward); ! [rejected] HEAD -> atom (atomic push failed)',
    );
    // With --porcelain the ref lines are on stdout.
    expect(
      await messageOf({
        stdout:
          'To /tmp/r.git\n!\trefs/heads/main:refs/heads/main\t[rejected] (fetch first)\nDone\n',
        stderr: "error: failed to push some refs to '/tmp/r.git'\n",
      }),
    ).toBe(
      "failed to push some refs to '/tmp/r.git': ! refs/heads/main:refs/heads/main " +
        '[rejected] (fetch first)',
    );
    // Without ref lines (a push that could not connect) the line stays as it is.
    expect(await messageOf({ stderr: "error: failed to push some refs to '/tmp/r.git'\n" })).toBe(
      "failed to push some refs to '/tmp/r.git'",
    );
  });

  it('keeps the list after a line that ends with a colon, and a wrapped sentence', async () => {
    expect(
      await messageOf({
        stderr:
          'The following paths are ignored by one of your .gitignore files:\nbuild\n' +
          'hint: Use -f if you really want to add them.\n',
      }),
    ).toBe('The following paths are ignored by one of your .gitignore files:\nbuild');
    expect(
      await messageOf({
        stderr:
          'error: the following file has staged content different from both the\n' +
          'file and the HEAD:\n    f\n(use -f to force removal)\n',
      }),
    ).toBe(
      'the following file has staged content different from both the\nfile and the HEAD:\n' +
        '    f\n(use -f to force removal)',
    );
    // A line with closing punctuation ends the message, and so does the next prefixed line.
    expect(
      await messageOf({
        stderr:
          'fatal: The current branch topic has no upstream branch.\n' +
          'To push the current branch and set the remote as upstream, use\n',
      }),
    ).toBe('The current branch topic has no upstream branch.');
    expect(
      await messageOf({
        stderr:
          "error: pathspec 'a' did not match any file(s) known to git\n" +
          "error: pathspec 'b' did not match any file(s) known to git\n",
      }),
    ).toBe("pathspec 'a' did not match any file(s) known to git");
    // A remote pads its lines with spaces.
    expect(
      await messageOf({
        stderr: 'remote: error: refusing to update checked out branch: refs/heads/main        \n',
      }),
    ).toBe('refusing to update checked out branch: refs/heads/main');
  });

  it('takes the error line before a fatal line that only closes the refusal', async () => {
    expect(
      await messageOf({
        stderr: 'error: refname refs/heads/nosuch not found\nfatal: Branch rename failed\n',
      }),
    ).toBe('refname refs/heads/nosuch not found');
    expect(
      await messageOf({
        stderr:
          'error: atomic push failed for ref refs/heads/main. status: 2\n' +
          'fatal: the remote end hung up unexpectedly\nTo /tmp/r.git\n' +
          ' ! [rejected]        main -> main (non-fast-forward)\n' +
          "error: failed to push some refs to '/tmp/r.git'\n",
      }),
    ).toBe(
      'atomic push failed for ref refs/heads/main. status: 2: ! [rejected] main -> main ' +
        '(non-fast-forward)',
    );
    // Alone, or with no error line before it, the fatal line is the message.
    // An `error:` reason before the closing `fatal:` keeps the lines it continues on.
    expect(
      await messageOf({
        stderr: 'error: reason:\n  detail\nfatal: the remote end hung up unexpectedly\n',
      }),
    ).toBe('reason:\n  detail');
    expect(await messageOf({ stderr: 'fatal: the remote end hung up unexpectedly\n' })).toBe(
      'the remote end hung up unexpectedly',
    );
  });

  it('stops at progress and Everything up-to-date, and counts the lines past twenty', async () => {
    expect(
      await messageOf({
        stderr: 'fatal: the remote end hung up unexpectedly\nEverything up-to-date\n',
      }),
    ).toBe('the remote end hung up unexpectedly');
    expect(
      await messageOf({
        stderr: 'fatal: early EOF\nfatal: index-pack failed\n',
      }),
    ).toBe('early EOF');
    // Past 20 lines the rest is counted.
    const hook = ['> lint-staged', ...Array.from({ length: 50 }, (_, i) => `line ${i}`)];
    expect(await messageOf({ stderr: `${hook.join('\n')}\n` })).toBe(
      [...hook.slice(0, 21), '... and 30 more lines'].join('\n'),
    );
  });

  it('takes the reason commit prints on stdout when Git printed nothing on stderr', async () => {
    expect(
      await messageOf(
        {
          stdout:
            'On branch main\nUntracked files:\n\tu\n\nnothing added to commit but untracked ' +
            'files present (use "git add" to track)\n',
        },
        ['commit'],
      ),
    ).toBe('nothing added to commit but untracked files present (use "git add" to track)');
    expect(await messageOf({ stdout: 'nothing to commit, working tree clean\n' }, ['commit'])).toBe(
      'nothing to commit, working tree clean',
    );
    // Only commit's: a diff whose last line reads the same is content.
    expect(
      await messageOf({ stdout: 'diff --git a/n b/n\n+x\n nothing to commit\n' }, ['diff']),
    ).toBe('Git exited with code 1');
    expect(
      await messageOf({ stdout: 'nothing to commit\n' }, ['-c', 'a.b=c', 'show', 'HEAD:n']),
    ).toBe('Git exited with code 1');
    // Other stdout (a diff of `diff --exit-code`, file contents) is not a message.
    expect(await messageOf({ stdout: 'diff --git a/.env b/.env\n+TOKEN=secret\n' })).toBe(
      'Git exited with code 1',
    );
    expect(await messageOf({})).toBe('Git exited with code 1');
  });
});

describe('CliRunner audit end event: credentials in stdout', () => {
  async function endStdout(args: string[], stdout: string): Promise<string | undefined> {
    const events: AuditEvent[] = [];
    const runner = new CliRunner(createMockAdapters({ exitCode: 0, stdout }), {
      audit: { onAudit: (event) => events.push(event) },
    });
    await runner.run({ type: 'global' }, args);
    const end = events.find((event) => event.type === 'end');
    return end?.type === 'end' ? end.stdout : undefined;
  }

  it('hides URL user information and queries, and extraHeader values, in the stdout it logs', async () => {
    expect(
      await endStdout(
        ['remote', '-v'],
        'origin\thttps://user:tok@h.test/r.git (fetch)\nlfs\thttps://h.test/o?sig=abc (push)\n',
      ),
    ).toBe('origin\thttps://***@h.test/r.git (fetch)\nlfs\thttps://h.test/o?*** (push)\n');
    // Without -z a value's line feeds are printed as they are, so a listing with a secret entry
    // is hidden whole; with -z each value ends at its NUL.
    expect(
      await endStdout(['config', '--list'], 'core.bare=false\nhttp.extraheader=Authorization: x\n'),
    ).toBe('***');
    expect(
      await endStdout(
        ['config', '--list'],
        'credential.helper=!f() {\necho password=tok\n}; f\nuser.name=Me\n',
      ),
    ).toBe('***');
    expect(
      await endStdout(
        ['config', '--list', '-z'],
        'credential.helper\n!f() {\necho password=tok\n}; f\0user.name\nMe\0',
      ),
    ).toBe('credential.helper\n***\0user.name\nMe\0');
    expect(
      await endStdout(['config', '--list'], 'credential.foo bar.helper=!echo\npassword=tok\n'),
    ).toBe('***');
    // A key whose value can hold a secret, read by name: the output is its bare value.
    for (const args of [
      ['config', 'core.sshCommand'],
      ['config', 'get', 'imap.pass'],
      ['config', '--get', 'imap.tunnel'],
      ['config', '--get-all', 'core.gitProxy'],
      ['config', '--show-origin', '--get', 'http.proxy'],
      ['config', 'remote.origin.proxy'],
      ['config', 'http.https://h.test/.proxy'],
    ]) {
      expect(await endStdout(args, 'sshpass -p tok ssh\n')).toBe('***');
    }
    expect(await endStdout(['config', 'http.proxyAuthMethod'], 'basic\n')).toBe('basic\n');
    // `config get` by a pattern or URL prints bare values unless `--show-names` is given.
    expect(await endStdout(['config', 'get', '--all', '--regexp', 'cred'], 'store\n')).toBe('***');
    expect(await endStdout(['config', 'get', '--url=https://h.test', 'http'], 'x\n')).toBe('***');
    expect(
      await endStdout(['config', 'get', '--show-names', '--regexp', 'user'], 'user.name Me\n'),
    ).toBe('user.name Me\n');
    // The last of an option and its negation counts.
    expect(
      await endStdout(
        ['config', 'get', '--show-names', '--no-show-names', '--regexp', 'x'],
        'tok\n',
      ),
    ).toBe('***');
    expect(
      await endStdout(['config', '--list', '-z', '--no-null'], 'sendemail.smtppass=first\ntok\n'),
    ).toBe('***');
    // `git var -l` lists the config as `config --list` does.
    expect(
      await endStdout(
        ['var', '-l'],
        'http.https://h.test/.extraheader=line1\nAuthorization: tok\nGIT_EDITOR=vi\n',
      ),
    ).toBe('***');
    expect(await endStdout(['var', '-l'], 'user.name=Me\nGIT_EDITOR=vi\n')).toBe(
      'user.name=Me\nGIT_EDITOR=vi\n',
    );
    expect(await endStdout(['config', '--list'], 'core.bare=false\n')).toBe('core.bare=false\n');
    expect(await endStdout(['config', '--get', 'credential.helper'], 'store\n')).toBe('***');
    // A header-like line on stdout is content: only its URL changes.
    expect(await endStdout(['log'], '> Note: see https://u:p@h.test/x\n')).toBe(
      '> Note: see https://***@h.test/x\n',
    );
    // `git config --get http.extraHeader` prints the bare value.
    expect(await endStdout(['config', '--get', 'http.extraHeader'], 'Authorization: x\n')).toBe(
      '***',
    );
    expect(await endStdout(['-C', '/r', 'config', 'get', 'http.extraheader'], '')).toBe('');
    // A Git global option that names a header does not hide another key's value.
    expect(
      await endStdout(['-c', 'http.extraHeader=X: y', 'config', '--get', 'user.name'], 'Me\n'),
    ).toBe('Me\n');
    // The helpers Git ships print the stored credential for `get`.
    expect(await endStdout(['credential-store', 'get'], 'password=tok\n')).toBe('');
    // Other output is reported as it is.
    expect(await endStdout(['log', '--oneline'], 'abc1234 subject\n')).toBe('abc1234 subject\n');
  });
});

describe('CliRunner GitError for git-lfs lock and transfer failures', () => {
  // stderr of git-lfs 3.8.1 and 2.13.3 against a local LFS server (the server's own messages are
  // the examples of git-lfs's docs/api/locking.md).
  async function errorOf(args: string[], stderr: string): Promise<GitError> {
    const runner = new CliRunner(createMockAdapters({ exitCode: 2, stderr }));
    const error = await runner.runOrThrow({ type: 'global' }, args).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return error as GitError;
  }

  it.each([
    [['lfs', 'lock', 'p.bin'], 'Locking p.bin failed: already created lock\n', 'lock-refused'],
    [['lfs', 'lock', '--json', 'p.bin'], 'Lock failed: already created lock\n', 'lock-refused'],
    [
      ['lfs', 'lock', 'q.bin'],
      'Locking q.bin failed: You must have push access to create a lock\n',
      'lock-refused',
    ],
    [['lfs', 'unlock', 'o.bin'], 'lock is owned by other\n', 'unlock-refused'],
    [
      ['lfs', 'unlock', '--id=999'],
      'Unable to unlock 999: unable to find lock\n',
      'unlock-refused',
    ],
  ] as const)('%j refused by the server: permission', async (args, stderr, failure) => {
    const error = await errorOf([...args], stderr);
    expect(error.lfsLockFailure()).toBe(failure);
    expect(error.category).toBe('permission');
    expect(error.isRetryable()).toBe(false);
    expect(error.message).toBe(stderr.trim());
  });

  it.each([
    ['unable to get lock ID: no matching locks found\n', 'no-matching-lock'],
    ['unable to get lock id: lfs: no matching locks found\n', 'no-matching-lock'],
    ['Cannot unlock file with uncommitted changes\n', 'uncommitted-changes'],
  ] as const)('unlock refused by git-lfs itself: %j', async (stderr, failure) => {
    const error = await errorOf(['lfs', 'unlock', 'p.bin'], stderr);
    expect(error.lfsLockFailure()).toBe(failure);
    expect(error.category).toBe('unknown');
  });

  it.each([
    [
      ['lfs', 'lock', 'z.bin'],
      'Locking z.bin failed: Post "http://h.test/none/locks": dial tcp 127.0.0.1:1: connect: connection refused\n',
    ],
    [
      ['lfs', 'lock', 'z.bin'],
      'Lock failed: Post "http://h.test/none/locks": dial tcp 127.0.0.1:1: connect: connection refused\n',
    ],
    [
      ['lfs', 'unlock', 'z.bin'],
      'unable to get lock ID: Get "http://h.test/none/locks?path=z.bin": dial tcp 127.0.0.1:1: connect: connection refused\n',
    ],
    [
      ['lfs', 'unlock', '--id=1'],
      'Unable to unlock 1: Post "http://h.test/none/locks/1/unlock": dial tcp 127.0.0.1:1: connect: connection refused\n',
    ],
  ] as const)('a lock server git-lfs cannot reach is network, not a refusal: %j', async (args, stderr) => {
    const error = await errorOf([...args], stderr);
    expect(error.category).toBe('network');
    expect(error.lfsLockFailure()).toBeUndefined();
  });

  it('is undefined for other commands and for an authentication failure', async () => {
    expect(
      (
        await errorOf(['lfs', 'push', 'origin', 'main'], 'lock is owned by other\n')
      ).lfsLockFailure(),
    ).toBeUndefined();
    const auth = await errorOf(
      ['lfs', 'lock', 'p.bin'],
      "fatal: could not read Username for 'http://h.test': terminal prompts disabled\n" +
        'Locking p.bin failed: Git credentials for http://h.test/r.git not found.\n',
    );
    expect(auth.category).toBe('auth');
    expect(auth.lfsLockFailure()).toBeUndefined();
  });

  it.each([
    [
      ['lfs', 'lock', 'p.bin'],
      'Locking p.bin failed: Authorization error: http://h.test/r.git/info/lfs/locks\n',
    ],
    [
      ['lfs', 'unlock', '--id=1'],
      'Unable to unlock 1: Authorization error: http://h.test/r.git/info/lfs/locks/1/unlock\n',
    ],
    [
      ['lfs', 'unlock', 'p.bin'],
      'unable to get lock ID: Authorization error: http://h.test/r.git/info/lfs/locks?path=p.bin\n',
    ],
  ] as const)('an authorization error after the lock prefix is auth, not a refusal: %j', async (args, stderr) => {
    const error = await errorOf([...args], stderr);
    expect(error.category).toBe('auth');
    expect(error.lfsLockFailure()).toBeUndefined();
  });

  it('takes the bare error of an unlock request by path as network', async () => {
    const error = await errorOf(
      ['lfs', 'unlock', 'p.bin'],
      'Post "http://h.test/r.git/info/lfs/locks/1/unlock": dial tcp 127.0.0.1:1: connect: connection refused\n',
    );
    expect(error.category).toBe('network');
    expect(error.lfsLockFailure()).toBeUndefined();
  });

  it('takes the unquoted unlock request error of an older git-lfs as network', async () => {
    const error = await errorOf(
      ['lfs', 'unlock', 'p.bin'],
      'Post https://h.test/r.git/info/lfs/locks/1/unlock: dial tcp 127.0.0.1:1: connect: connection refused\n',
    );
    expect(error.category).toBe('network');
  });

  it.each([
    [
      ['lfs', 'lock', 'p'],
      'Locking p failed: Post "https://h.test/r.git/info/lfs/locks": tls: failed to verify certificate: x509: certificate signed by unknown authority\n',
    ],
    [
      ['lfs', 'unlock', '--id=1'],
      'Unable to unlock 1: Post "https://h.test/r.git/info/lfs/locks/1/unlock": tls: failed to verify certificate: x509: certificate signed by unknown authority\n',
    ],
    [
      ['lfs', 'unlock', 'p'],
      'Post "https://h.test/r.git/info/lfs/locks/1/unlock": tls: failed to verify certificate: x509: certificate signed by unknown authority\n',
    ],
  ] as const)('does not take a request that failed before the server answered for a refusal: %j', async (args, stderr) => {
    const error = await errorOf([...args], stderr);
    expect(error.category).not.toBe('permission');
    expect(error.lfsLockFailure()).toBeUndefined();
  });

  it.each([
    [['lfs', 'lock', 'p.bin'], 'Locking p.bin failed: chmod p.bin: operation not permitted\n'],
    [['lfs', 'unlock', '--id=1'], 'Unable to unlock 1: chmod p.bin: operation not permitted\n'],
    [['lfs', 'unlock', 'p.bin'], 'chmod p.bin: operation not permitted\n'],
  ] as const)('does not take a local chmod failure for a refusal: %j', async (args, stderr) => {
    const error = await errorOf([...args], stderr);
    expect(error.category).not.toBe('permission');
    expect(error.lfsLockFailure()).toBeUndefined();
  });

  it.each([
    [
      ['lfs', 'lock', 'p.bin'],
      'Locking p.bin failed: Rate limit exceeded: https://h.test/r.git/info/lfs/locks\n',
    ],
    [
      ['lfs', 'unlock', '--id=1'],
      'Unable to unlock 1: Server error https://h.test/r.git/info/lfs/locks/1/unlock from HTTP 503\n',
    ],
    [
      ['lfs', 'lock', 'p.bin'],
      'Locking p.bin failed: Server error: https://h.test/r.git/info/lfs/locks\n',
    ],
    [
      ['lfs', 'unlock', 'p.bin'],
      'Server error https://h.test/r.git/info/lfs/locks/1/unlock from HTTP 502\n',
    ],
  ] as const)('takes a 429 or 5xx answer after the lock prefix as lfs: %j', async (args, stderr) => {
    const error = await errorOf([...args], stderr);
    expect(error.category).toBe('lfs');
    expect(error.lfsLockFailure()).toBeUndefined();
  });

  it.each([
    [
      ['lfs', 'lock', 'p.bin'],
      'Locking p.bin failed: Repository or object not found: https://h.test/r.git/info/lfs/locks\nCheck that it exists and that you have proper access to it\n',
    ],
    [
      ['lfs', 'unlock', '--id=1'],
      'Unable to unlock 1: Repository or object not found: https://h.test/r.git/info/lfs/locks/1/unlock\n',
    ],
    [
      ['lfs', 'unlock', 'p.bin'],
      'unable to get lock ID: Repository or object not found: https://h.test/r.git/info/lfs/locks?path=p.bin\n',
    ],
    [
      ['lfs', 'unlock', 'p.bin'],
      'unable to get lock id: LFS: Repository or object not found: https://h.test/r.git/info/lfs/locks?path=p.bin\n',
    ],
  ] as const)('takes the default 404 message of every lock command as lfs: %j', async (args, stderr) => {
    const error = await errorOf([...args], stderr);
    expect(error.category).toBe('lfs');
    expect(error.lfsLockFailure()).toBeUndefined();
    // No locks API or a wrong URL: a retry gets the same answer.
    expect(error.isRetryable()).toBe(false);
  });

  it.each([
    'error: Authentication error: Authentication required: Authorization error: https://h.test/r.git/info/lfs/locks/verify\n',
    'ERROR: Authentication error: Authentication required: verify refused 403\n',
  ])('takes a refused lock verification before a push as auth: %j', async (stderr) => {
    const error = await errorOf(['lfs', 'push', 'origin', 'main'], stderr);
    expect(error.category).toBe('auth');
    expect(error.needsAuthentication()).toBe(true);
  });

  it.each([
    '500',
    '503',
    '429',
  ])('takes a %s answer for one object of a batch as lfs', async (status) => {
    const error = await errorOf(
      ['lfs', 'push', 'origin', 'main'],
      `[${'a'.repeat(64)}] object refused ${status}: [${status}] object refused ${status}\n`,
    );
    expect(error.category).toBe('lfs');
    expect(error.isRetryable()).toBe(true);
  });

  it('finds the lfs command after a Git binary named like a command', async () => {
    const runner = new CliRunner(
      createMockAdapters({ exitCode: 1, stderr: 'lock is owned by other\n' }),
      {
        gitBinary: 'config',
      },
    );
    const error = (await runner
      .runOrThrow({ type: 'worktree', workdir: '/r' }, ['lfs', 'unlock', 'p.bin'])
      .catch((e: unknown) => e)) as GitError;
    expect(error.category).toBe('permission');
    // Read before redaction, which hides every word after a first word `config`.
    expect(error.lfsLockFailure()).toBe('unlock-refused');
  });

  it('leaves the same bare line from another command to the usual patterns', async () => {
    const error = await errorOf(
      ['commit', '-m', 'x'],
      'Post "http://h.test/r.git/info/lfs/locks/1/unlock": dial tcp 127.0.0.1:1: connect: connection refused\n',
    );
    expect(error.category).not.toBe('network');
  });

  it('does not take a directory named lfs for the command', async () => {
    const error = await errorOf(['-C', 'lfs', 'unlock'], 'lock is owned by other\n');
    expect(error.lfsLockFailure()).toBeUndefined();
  });

  async function stdoutErrorOf(args: string[], stdout: string, stderr = ''): Promise<GitError> {
    const runner = new CliRunner(createMockAdapters({ exitCode: 1, stdout, stderr }));
    const error = await runner.runOrThrow({ type: 'worktree', workdir: '/r' }, args).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(GitError);
    return error as GitError;
  }

  it('takes the reason git-lfs prints only on stdout', async () => {
    const error = await stdoutErrorOf(
      ['lfs', 'push', 'origin'],
      'At least one ref must be supplied without --all\n',
    );
    expect(error.message).toBe('At least one ref must be supplied without --all');
  });

  it('takes the objects a push is missing from stdout, after the locking warning', async () => {
    const error = await stdoutErrorOf(
      ['lfs', 'push', 'origin', 'main'],
      'Git LFS upload failed:\n  (missing) a.bin (abc)\n' +
        'hint: Your push was rejected due to missing or corrupt local objects.\n' +
        'hint: You can disable this check with: `git config lfs.allowincompletepush true`\n',
      'Locking support detected on remote "origin". Consider enabling it with:\n' +
        '  $ git config lfs.http://h.test/r.git/info/lfs.locksverify true\n',
    );
    expect(error.message).toBe(
      'Git LFS upload failed:\n  (missing) a.bin (abc)\n' +
        'hint: Your push was rejected due to missing or corrupt local objects.\n' +
        'hint: You can disable this check with: `git config lfs.allowincompletepush true`',
    );
  });

  it("takes git lfs install's conflict with an existing filter from stdout", async () => {
    const error = await stdoutErrorOf(
      ['lfs', 'install'],
      'warning: the "filter.lfs.clean" attribute should be "git-lfs clean -- %f" but is "foo"\n' +
        'Run `git lfs install --force` to reset Git configuration.\n',
    );
    expect(error.message).toBe(
      'warning: the "filter.lfs.clean" attribute should be "git-lfs clean -- %f" but is "foo"\n' +
        'Run `git lfs install --force` to reset Git configuration.',
    );
  });

  it('hides credentials in a reason taken from stdout', async () => {
    const error = await stdoutErrorOf(
      ['lfs', 'push', 'origin', 'main'],
      'Git LFS upload failed:\n  (missing) https://u:tg-secret@h.test/x (abc)\n',
    );
    expect(error.message).not.toContain('tg-secret');
    expect(String(error)).not.toContain('tg-secret');
  });

  it('hides a secret config value in a reason taken from stdout, as the stdout rules do', async () => {
    const error = await stdoutErrorOf(
      ['lfs', 'install'],
      'warning: conflicting configuration\ncredential.helper=!f() { echo password=tg-secret; }; f\n',
    );
    expect(error.message).not.toContain('tg-secret');
    expect(error.message).toContain('warning: conflicting configuration');
  });

  it('leaves out the locking warning and hides a credential header in a reason from stdout', async () => {
    const error = await stdoutErrorOf(
      ['lfs', 'locks'],
      'Remote "origin" does not support the Git LFS locking API. Consider disabling it with:\n' +
        '  $ git config lfs.https://h.test/r.git/info/lfs.locksverify false\n' +
        'request failed\n  Authorization: Basic tg-secret\n',
    );
    expect(error.message).toBe('request failed\n  Authorization: ***');
  });

  it('does not take stdout as the message of a command other than git lfs', async () => {
    const error = await stdoutErrorOf(['add', 'lfs'], 'some output\n');
    expect(error.message).toBe('Git exited with code 1');
  });

  const OID = 'a5c66bb4b5e430d98bffa9a5e84eed98c4654152c8a06aef5c1c7402c0481d38';
  const WARNING =
    'Locking support detected on remote "origin". Consider enabling it with:\n' +
    '  $ git config lfs.http://h.test/r.git/info/lfs.locksverify true\n';
  it.each([
    // A 401 or 403 for one object of the batch response, with the server's message.
    [
      `${WARNING}[${OID}] object refused 401: [401] object refused 401\n`,
      'auth',
      false,
      `[${OID}] object refused 401: [401] object refused 401`,
    ],
    [
      `[${OID}] object refused 403: [403] object refused 403\n`,
      'auth',
      false,
      `[${OID}] object refused 403: [403] object refused 403`,
    ],
    // git-lfs's own words for a 403 without a message (lfshttp/errors.go defaultErrors).
    [
      `${WARNING}batch response: Authorization error: http://h.test/r.git/info/lfs/objects/batch\nCheck that you have proper access to the repository\n`,
      'auth',
      false,
      'batch response: Authorization error: http://h.test/r.git/info/lfs/objects/batch\nCheck that you have proper access to the repository',
    ],
    [
      `LFS: Authorization error: http://h.test/obj/${OID}\nCheck that you have proper access to the repository\n`,
      'auth',
      false,
      `LFS: Authorization error: http://h.test/obj/${OID}\nCheck that you have proper access to the repository`,
    ],
    [
      'batch response: Repository or object not found: http://h.test/r.git/info/lfs/objects/batch\nCheck that it exists and that you have proper access to it\n',
      'lfs',
      false,
      'batch response: Repository or object not found: http://h.test/r.git/info/lfs/objects/batch\nCheck that it exists and that you have proper access to it',
    ],
    [
      `${WARNING}batch response: Insufficient server storage: http://h.test/r.git/info/lfs/objects/batch\n`,
      'lfs',
      false,
      'batch response: Insufficient server storage: http://h.test/r.git/info/lfs/objects/batch',
    ],
    // A 5xx (`Fatal error: `) and a 429 keep the lfs category and stay retryable.
    [
      `${WARNING}Fatal error: Server error: http://h.test/obj/${OID}\n`,
      'lfs',
      true,
      `Fatal error: Server error: http://h.test/obj/${OID}`,
    ],
    [
      "batch response: Fatal error: batch refused 500\n\nErrors logged to '/w/.git/lfs/logs/1.log'.\nUse `git lfs logs last` to view the log.\n",
      'lfs',
      true,
      'batch response: Fatal error: batch refused 500',
    ],
    [
      'batch response: LFS: Rate limit exceeded: http://h.test/r.git/info/lfs/objects/batch\n',
      'lfs',
      true,
      'batch response: LFS: Rate limit exceeded: http://h.test/r.git/info/lfs/objects/batch',
    ],
  ] as const)('lfs push: %j', async (stderr, category, retryable, message) => {
    const error = await errorOf(['lfs', 'push', 'origin', 'main'], stderr);
    expect(error.category).toBe(category);
    expect(error.isRetryable()).toBe(retryable);
    expect(error.needsAuthentication()).toBe(category === 'auth');
    expect(error.message).toBe(message);
  });

  describe('under tracing (GIT_TRACE, onTrace, GIT_CURL_VERBOSE)', () => {
    // stderr of git-lfs 3.8.1 with Git 2.98.0 against a local LFS server; the same failures without
    // tracing give the messages and categories expected here.
    const at = (n: number) => `20:08:39.8${String(n).padStart(5, '0')}`;
    const exec = (n: number, args: string) =>
      `${at(n)} trace git-lfs: exec: git -c 'filter.lfs.smudge=' -c 'filter.lfs.clean=' ${args}`;

    it('takes the message and category from git-lfs lines, not its trace', async () => {
      const stderr = [
        `${at(1)} git.c:815               trace: exec: git-lfs lock a.bin`,
        exec(2, 'rev-parse --git-dir --show-toplevel'),
        `${at(3)} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/locks`,
        `${at(4)} trace git-lfs: HTTP: 500`,
        `${at(5)} trace git-lfs: HTTP: {"message":"lock server exploded"}`,
        'Locking a.bin failed: lock server exploded',
        '',
      ].join('\n');
      const error = await errorOf(['lfs', 'lock', 'a.bin'], stderr);
      expect(error.message).toBe('Locking a.bin failed: lock server exploded');
      expect(error.category).toBe('permission');
      expect(error.lfsLockFailure()).toBe('lock-refused');
    });

    it('leaves out the request and answer that GIT_CURL_VERBOSE writes, and their bodies', async () => {
      const refused = [
        `${at(3)} trace git-lfs: HTTP: POST http://127.0.0.1:1/x.git/info/lfs/locks`,
        '> POST /x.git/info/lfs/locks HTTP/1.1',
        '> Host: 127.0.0.1:1',
        '> Content-Type: application/vnd.git-lfs+json; charset=utf-8',
        '> ',
        'Locking a.bin failed: Post "http://127.0.0.1:1/x.git/info/lfs/locks": dial tcp 127.0.0.1:1: connect: connection refused',
        '',
      ].join('\n');
      const error = await errorOf(['lfs', 'lock', 'a.bin'], refused);
      expect(error.message).toMatch(/^Locking a\.bin failed: Post .*connection refused$/);
      expect(error.category).toBe('network');

      const answered = [
        `${at(3)} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/locks`,
        '> POST /r/info/lfs/locks HTTP/1.1',
        '> Host: 127.0.0.1:1',
        '> ',
        `{"path":"a.bin","ref":{"name":"refs/heads/main"}}${at(4)} trace git-lfs: HTTP: 500`,
        '',
        '',
        '< HTTP/1.1 500 Internal Server Error',
        '< Content-Type: application/vnd.git-lfs+json',
        '< ',
        `${at(5)} trace git-lfs: HTTP: {"message":"lock server exploded"}`,
        '{"message":"lock server exploded"}Locking a.bin failed: lock server exploded',
        '',
      ].join('\n');
      const lock = await errorOf(['lfs', 'lock', 'a.bin'], answered);
      expect(lock.message).toBe('Locking a.bin failed: lock server exploded');
      expect(lock.category).toBe('permission');
      expect(lock.lfsLockFailure()).toBe('lock-refused');
    });

    it('keeps the reason of a transfer when git-lfs traced it first', async () => {
      const stderr = [
        `${at(1)} trace git-lfs: HTTP: POST http://127.0.0.1:1/a401/r.git/info/lfs/objects/batch`,
        `${at(2)} trace git-lfs: HTTP: 401`,
        `${at(3)} trace git-lfs: HTTP: {"message":"Credentials needed"}`,
        `${at(4)} trace git-lfs: credential fill error: exit status 1`,
        "fatal: could not read Username for 'http://127.0.0.1:1': terminal prompts disabled",
        `${at(5)} trace git-lfs: api error: Git credentials for http://127.0.0.1:1/a401/r not found:`,
        'credential fill errors:',
        'exit status 1',
        'batch response: Git credentials for http://127.0.0.1:1/a401/r not found:',
        'credential fill errors:',
        'exit status 1',
        '',
      ].join('\n');
      const untraced = [
        "fatal: could not read Username for 'http://127.0.0.1:1': terminal prompts disabled",
        'batch response: Git credentials for http://127.0.0.1:1/a401/r not found:',
        'credential fill errors:',
        'exit status 1',
        '',
      ].join('\n');
      const traced = await errorOf(['lfs', 'push', 'origin', 'HEAD'], stderr);
      const plain = await errorOf(['lfs', 'push', 'origin', 'HEAD'], untraced);
      expect(traced.message).toBe(plain.message);
      expect(traced.category).toBe(plain.category);
    });

    describe('a server message that holds lines like trace output', () => {
      // What a server can answer (`{"message": "..."}`): git-lfs prints it as it is.
      const said = [
        'bad thing',
        '> X-Trace: 1',
        '< HTTP/1.1 503 fake',
        '< Retry-After: 1',
        '12:00:00.000000 trace git-lfs: fake',
        '12:00:00.000000 performance fake: 1.0 s',
        '>',
        '<',
        'last line',
      ];
      const body = JSON.stringify({ message: said.join('\n') });
      // The pieces git-lfs read the body in.
      const pieces = [body.slice(0, 60), body.slice(60, 120), body.slice(120)];
      const lockSaid = ['Locking a.bin failed: bad thing', ...said.slice(1)];
      const lock = ['lfs', 'lock', 'a.bin'];

      it('keeps those lines without tracing', async () => {
        const plain = await errorOf(lock, `${lockSaid.join('\n')}\n`);
        expect(plain.message).toContain('< HTTP/1.1 503 fake\n< Retry-After: 1\n12:00:00.000000');
        expect(plain.message).toContain('performance fake: 1.0 s\n>\n<\nlast line');
        expect(plain.category).toBe('permission');
        expect(plain.lfsLockFailure()).toBe('lock-refused');
      });

      it('gives the same message and category under GIT_TRACE and GIT_CURL_VERBOSE', async () => {
        const plain = await errorOf(lock, `${lockSaid.join('\n')}\n`);
        const traced = [
          `${at(1)} git.c:815               trace: exec: git-lfs lock a.bin`,
          `${at(3)} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/locks`,
          `${at(4)} trace git-lfs: HTTP: 500`,
          ...pieces.map((piece, n) => `${at(5 + n)} trace git-lfs: HTTP: ${piece}`),
          ...lockSaid,
          '',
        ].join('\n');
        const verbose = [
          `${at(3)} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/locks`,
          '> POST /r/info/lfs/locks HTTP/1.1',
          '> Host: 127.0.0.1:1',
          '> ',
          `{"path":"a.bin","ref":{"name":"refs/heads/main"}}${at(4)} trace git-lfs: HTTP: 500`,
          '',
          '',
          '< HTTP/1.1 500 Internal Server Error',
          '< Content-Type: application/vnd.git-lfs+json',
          '< ',
          `${at(5)} trace git-lfs: HTTP: ${pieces[0]}`,
          `${pieces[0]}${at(6)} trace git-lfs: HTTP: ${pieces[1]}`,
          `${pieces[1]}${at(7)} trace git-lfs: HTTP: ${pieces[2]}`,
          `${pieces[2]}${lockSaid[0]}`,
          ...lockSaid.slice(1),
          '',
        ].join('\n');
        for (const stderr of [traced, verbose]) {
          const error = await errorOf(lock, stderr);
          expect(error.message).toBe(plain.message);
          expect(error.category).toBe(plain.category);
          expect(error.lfsLockFailure()).toBe('lock-refused');
          expect(error.context.stderr).not.toContain('bad thing\\n');
        }
      });

      it('leaves out the traced copy of an error that git-lfs prints again', async () => {
        const push = ['lfs', 'push', 'origin', 'HEAD'];
        const printed = ['batch response: Fatal error: bad thing', ...said.slice(1)];
        const plain = await errorOf(push, `${printed.join('\n')}\n`);
        const traced = [
          `${at(3)} trace git-lfs: HTTP: POST http://127.0.0.1:1/r/info/lfs/objects/batch`,
          `${at(4)} trace git-lfs: HTTP: 500`,
          ...pieces.map((piece, n) => `${at(5 + n)} trace git-lfs: HTTP: ${piece}`),
          `${at(8)} trace git-lfs: api error: Fatal error: bad thing`,
          ...said.slice(1),
          ...printed,
          '',
        ].join('\n');
        const error = await errorOf(push, traced);
        expect(error.message).toBe(plain.message);
        expect(error.category).toBe(plain.category);
      });
    });

    it('leaves out git-lfs performance timings and the batch body copy', async () => {
      const stderr = [
        `${at(1)} performance ScanMultiRangeToRemote: 0.004270119 s`,
        `${at(1)} trace git-lfs: HTTP: 500`,
        '',
        '< HTTP/1.1 500 Internal Server Error',
        '< ',
        `${at(2)} trace git-lfs: HTTP: {"message":"lfs server exploded"}`,
        `{"message":"lfs server exploded"}${at(3)} trace git-lfs: api error: Fatal error: lfs server exploded`,
        'batch response: Fatal error: lfs server exploded',
        '',
        "Errors logged to '/tmp/w/.git/lfs/logs/20270101T195319.86073119.log'.",
        'Use `git lfs logs last` to view the log.',
        '',
      ].join('\n');
      const error = await errorOf(['lfs', 'push', 'origin', 'HEAD'], stderr);
      expect(error.message).toBe('batch response: Fatal error: lfs server exploded');
      expect(error.category).toBe('lfs');
    });
  });
});
