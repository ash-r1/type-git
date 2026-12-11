import { cloneConfigArgs } from '../core/clone-config.js';
import {
  checkedConfigKey,
  checkedOperand,
  checkedOptionValue,
  checkedRefSortKey,
} from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import {
  parseScopedConfigList,
  UNTRUSTED_REPO_MIN_GIT_VERSION,
  unsafeRepoConfigKeys,
  untrustedRepoConfigOverrides,
} from '../core/untrusted-repo.js';
import { registerCommandHost } from '../internal/command-host.js';
import { listConfig, readConfig, readTypedConfig } from '../internal/config.js';
import { parseLfsVersion } from '../internal/lfs-output.js';
/**
 * Git implementation - repository-agnostic operations
 */

import type { FsAdapter, RuntimeAdapters } from '../core/adapters.js';
import type {
  CloneOpts,
  Git,
  GlobalConfigListOpts,
  GlobalConfigOperations,
  GlobalLfsInstallOpts,
  GlobalLfsOperations,
  GlobalLfsUninstallOpts,
  InitOpts,
  LsRemoteOpts,
  LsRemoteResult,
} from '../core/git.js';
import type {
  BareRepo,
  ConfigEntry,
  ConfigGetOpts,
  ConfigKey,
  ConfigSchema,
  ConfigSetOpts,
  WorktreeRepo,
} from '../core/repo.js';
import type {
  ExecOpts,
  ExecutionContext,
  GitOpenOptions,
  RawExecOpts,
  RawResult,
} from '../core/types.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { parseLsRemote } from '../parsers/index.js';
import { CliRunner, type CliRunnerOptions, isRootedPath } from '../runner/cli-runner.js';
import { BareRepoImpl } from './bare-repo-impl.js';
import { splitRawOpts } from './raw-opts.js';
import { WorktreeRepoImpl } from './worktree-repo-impl.js';

// Regex for parsing git version output
const GIT_VERSION_REGEX = /git version (\S+)/;

/**
 * Build clone command arguments from options using a data-driven approach
 */
function buildCloneArgs(opts?: CloneOpts): string[] {
  const args: string[] = ['clone'];

  if (!opts) {
    return args;
  }

  // Boolean flags that just add a flag
  const booleanFlags: [keyof CloneOpts, string][] = [
    ['verbose', '--verbose'],
    ['quiet', '--quiet'],
    ['bare', '--bare'],
    ['mirror', '--mirror'],
    ['rejectShallow', '--reject-shallow'],
    ['singleBranch', '--single-branch'],
    ['noCheckout', '--no-checkout'],
    ['sparse', '--sparse'],
    ['local', '--local'],
    ['noHardlinks', '--no-hardlinks'],
    ['shared', '--shared'],
    ['dissociate', '--dissociate'],
    ['recurseSubmodules', '--recurse-submodules'],
    ['shallowSubmodules', '--shallow-submodules'],
    ['remoteSubmodules', '--remote-submodules'],
    ['noTags', '--no-tags'],
    ['alsoFilterSubmodules', '--also-filter-submodules'],
    ['ipv4', '--ipv4'],
    ['ipv6', '--ipv6'],
  ];

  for (const [key, flag] of booleanFlags) {
    if (opts[key]) {
      args.push(flag);
    }
  }

  // String flags with values
  const stringFlags: [keyof CloneOpts, string][] = [
    ['branch', '--branch'],
    ['reference', '--reference'],
    ['referenceIfAble', '--reference-if-able'],
    ['template', '--template'],
    ['origin', '--origin'],
    ['separateGitDir', '--separate-git-dir'],
    ['filter', '--filter'],
  ];

  for (const [key, flag] of stringFlags) {
    const value = opts[key];
    if (typeof value === 'string') {
      args.push(flag, value);
    }
  }

  // Numeric flags
  if (opts.depth !== undefined) {
    args.push('--depth', String(opts.depth));
  }

  if (opts.jobs !== undefined) {
    args.push('--jobs', String(opts.jobs));
  }

  // Special: shallowSince can be Date or string
  if (opts.shallowSince) {
    const since =
      opts.shallowSince instanceof Date ? opts.shallowSince.toISOString() : opts.shallowSince;
    args.push('--shallow-since', since);
  }

  // Special: shallowExclude can be string or array
  if (opts.shallowExclude) {
    const excludes = Array.isArray(opts.shallowExclude)
      ? opts.shallowExclude
      : [opts.shallowExclude];
    for (const exclude of excludes) {
      args.push('--shallow-exclude', exclude);
    }
  }

  // Special: config is key-value pairs, limited to data-only keys
  if (opts.config) {
    args.push(...cloneConfigArgs(opts.config));
  }

  return args;
}

/**
 * Default minimum supported Git version.
 *
 * This is the minimum version required when `useLegacyVersion` is false (the default).
 * Use `useLegacyVersion: true` to allow older Git versions (2.25.0+).
 */
export const MIN_GIT_VERSION = '2.30.0';

/**
 * Legacy minimum Git version
 *
 * When `useLegacyVersion: true` is set, this version is used as the minimum.
 * Git 2.25.0 is the default version on Ubuntu 20.04 LTS.
 */
export const LEGACY_GIT_VERSION = '2.25.0';

/**
 * Options for creating a Git instance
 */
export type CreateGitOptions = CliRunnerOptions & {
  /** Runtime adapters (exec, fs) */
  adapters: RuntimeAdapters;
  /**
   * Controls whether to perform a Git version check during initialization.
   * When true, skips the Git version check. When false (default), throws
   * GitError if Git version is below the minimum required version.
   * @default false
   */
  skipVersionCheck?: boolean;
  /**
   * Allow legacy Git versions (2.25.0+) instead of requiring 2.30.0+.
   *
   * Use this for environments with older Git installations such as
   * Ubuntu 20.04 LTS which ships with Git 2.25.1 by default.
   *
   * @default false
   */
  useLegacyVersion?: boolean;
};

/**
 * Regex for parsing version strings
 */
const VERSION_REGEX = /^(\d+)\.(\d+)\.(\d+)/;

/**
 * Parse a version string into an array of numbers
 * Handles formats like "2.30.0", "2.30.0.windows.1", "2.30.0-rc0"
 *
 * @param version - Version string to parse
 * @returns Tuple of [major, minor, patch] version numbers. Returns [0, 0, 0] for malformed versions.
 */
export function parseVersion(version: string): [number, number, number] {
  // Extract the semantic version part (e.g., "2.30.0" from "2.30.0.windows.1")
  const match = version.match(VERSION_REGEX);
  if (!match) {
    return [0, 0, 0];
  }
  return [
    Number.parseInt(match[1] as string, 10),
    Number.parseInt(match[2] as string, 10),
    Number.parseInt(match[3] as string, 10),
  ];
}

/**
 * Compare two version strings
 *
 * @param a - First version string
 * @param b - Second version string
 * @returns negative if a < b, 0 if a == b, positive if a > b
 */
export function compareVersions(a: string, b: string): number {
  const [aMajor, aMinor, aPatch] = parseVersion(a);
  const [bMajor, bMinor, bPatch] = parseVersion(b);

  if (aMajor !== bMajor) {
    return aMajor - bMajor;
  }
  if (aMinor !== bMinor) {
    return aMinor - bMinor;
  }
  return aPatch - bPatch;
}

/** CredentialConfig fields that type-git does not implement; setting one throws. */
const UNSUPPORTED_CREDENTIAL_FIELDS = [
  'provider',
  'password',
  'token',
  'fallback',
  'onAuthFailure',
] as const;

/**
 * Convert GitOpenOptions to CliRunnerOptions.
 *
 * `credentialHelper` is the same setting as `credential.helper`; `credential.username` becomes
 * `-c credential.username=<name>`; `ignoreSystemConfig` sets `GIT_CONFIG_NOSYSTEM`. Credential fields that would need type-git to answer Git's credential
 * requests itself are refused rather than ignored, so a caller does not believe authentication
 * is configured when it is not.
 */
function toCliRunnerOptions(opts?: GitOpenOptions): CliRunnerOptions {
  if (!opts) {
    return {};
  }
  if (opts.ignoreSystemConfig !== undefined && typeof opts.ignoreSystemConfig !== 'boolean') {
    throw new GitArgumentError('open: ignoreSystemConfig must be a boolean');
  }
  const credential = opts.credential;
  for (const field of UNSUPPORTED_CREDENTIAL_FIELDS) {
    if (credential?.[field] !== undefined) {
      throw new GitArgumentError(
        `open: credential.${field} is not supported; configure a credential helper with ` +
          'credential.helper or credential.helperPath, or set GIT_ASKPASS through env.',
      );
    }
  }
  for (const [name, value] of [
    ['credentialHelper', opts.credentialHelper],
    ['credential.helper', credential?.helper],
    ['credential.helperPath', credential?.helperPath],
    ['credential.username', credential?.username],
  ] as const) {
    if (value !== undefined && (typeof value !== 'string' || /[\0\n]/.test(value))) {
      throw new GitArgumentError(`open: ${name} must be a string without NUL or newline`);
    }
  }
  if (
    opts.credentialHelper !== undefined &&
    credential?.helper !== undefined &&
    opts.credentialHelper !== credential.helper
  ) {
    throw new GitArgumentError(
      'open: credentialHelper and credential.helper name different helpers; set only one.',
    );
  }
  const helper = credential?.helper ?? opts.credentialHelper;
  const helperPath = credential?.helperPath;

  return {
    env: opts.ignoreSystemConfig === true ? { ...opts.env, GIT_CONFIG_NOSYSTEM: '1' } : opts.env,
    inheritEnv: opts.inheritEnv,
    pathPrefix: opts.pathPrefix,
    home: opts.home,
    // Without a helper or a path, keep the credential configured on createGit.
    credential:
      helper !== undefined || helperPath !== undefined
        ? {
            ...(helper !== undefined ? { helper } : {}),
            ...(helperPath !== undefined ? { helperPath } : {}),
          }
        : undefined,
    configOverrides: [
      ...(opts.untrusted === true ? untrustedRepoConfigOverrides() : []),
      ...(credential?.username !== undefined ? [`credential.username=${credential.username}`] : []),
    ],
  };
}

/** Directory entry names, failing as `CapabilityMissing` when the adapter cannot list them. */
async function listDirectory(fs: RuntimeAdapters['fs'], dirPath: string): Promise<string[]> {
  if (fs.readDirectory === undefined) {
    throw new GitError(
      'CapabilityMissing',
      'untrusted: true needs a file system adapter that implements readDirectory',
    );
  }
  return await fs.readDirectory(dirPath);
}

/**
 * Refuse a repository whose own configuration can make Git run a program (untrusted mode).
 * `label` names the repository in messages. A submodule's Git directory sets `core.worktree`,
 * which `allowWorktree` accepts; the caller then checks where it points.
 *
 * Git also reads a remote that the configuration does not define from the legacy
 * `$GIT_COMMON_DIR/remotes/<name>` and `branches/<name>` files, whose URLs this check cannot see,
 * so a repository with any entry there is refused too.
 */
async function assertDataOnlyRepoConfig(
  runner: CliRunner,
  fs: RuntimeAdapters['fs'],
  context: Exclude<ExecutionContext, { type: 'global' }>,
  label: string,
  allowWorktree = false,
): Promise<void> {
  const where = context.type === 'bare' ? { gitDir: context.gitDir } : { workdir: context.workdir };
  const result = await runner.run(context, ['config', '--list', '--show-scope', '-z']);
  if (result.exitCode !== 0) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Could not read the configuration of untrusted repository ${label}`,
      { ...where, exitCode: result.exitCode, stderr: result.stderr },
    );
  }
  const unsafe = unsafeRepoConfigKeys(parseScopedConfigList(result.stdout)).filter(
    (key) => !(allowWorktree && key.toLowerCase() === 'core.worktree'),
  );
  if (unsafe.length > 0) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: its configuration sets keys that are not ` +
        `data-only: ${unsafe.join(', ')}`,
      where,
    );
  }

  for (const name of ['remotes', 'branches']) {
    const located = await revParsePath(runner, context, [
      '--path-format=absolute',
      '--git-path',
      name,
    ]);
    if (located.exitCode !== 0) {
      throw new GitError(
        'UnsafeRepoConfig',
        `Could not locate the Git directory of untrusted repository ${label}`,
        { ...where, exitCode: located.exitCode, stderr: located.stderr },
      );
    }
    if ((await listDirectory(fs, located.path)).length > 0) {
      throw new GitError(
        'UnsafeRepoConfig',
        `Refusing untrusted repository ${label}: ${located.path} defines remotes outside its ` +
          'configuration',
        where,
      );
    }
  }
}

/**
 * Remove the line break Git prints after a path. A POSIX path may end in a carriage return, so it
 * is removed only on Windows, where a path cannot contain one.
 */
function stripLineBreak(output: string): string {
  const line = output.endsWith('\n') ? output.slice(0, -1) : output;
  return process.platform === 'win32' && line.endsWith('\r') ? line.slice(0, -1) : line;
}

/**
 * Run `git rev-parse <args>` for a single path and return it whole. Git prints the path as is,
 * so a newline inside it is kept; only the line break Git adds at the end is removed.
 */
async function revParsePath(
  runner: CliRunner,
  context: ExecutionContext,
  args: string[],
): Promise<{ exitCode: number; stderr: string; path: string }> {
  const result = await runner.run(context, ['rev-parse', ...args]);
  return {
    exitCode: result.exitCode,
    stderr: result.stderr,
    path: stripLineBreak(result.stdout),
  };
}

/**
 * Apply {@link assertDataOnlyRepoConfig} to every populated submodule below `workdir`, at any
 * depth. Git runs commands such as `status` inside submodules, where the submodule's own
 * configuration (for example a clean filter) applies; the `-c` overrides reach those commands,
 * but driver keys cannot be overridden by name.
 *
 * `expectedTop`, when given, is the top-level directory Git must report for `workdir`: a
 * submodule's `core.worktree` must point back at the submodule's own directory.
 */
async function assertDataOnlySubmoduleConfigs(
  runner: CliRunner,
  fs: RuntimeAdapters['fs'],
  workdir: string,
  label: string,
  expectedTop?: string,
): Promise<void> {
  const context: ExecutionContext = { type: 'worktree', workdir };
  // Each path is queried on its own, because a path may itself contain a newline.
  const topResult = await revParsePath(runner, context, ['--show-toplevel']);
  const gitDirResult = await revParsePath(runner, context, ['--absolute-git-dir']);
  const index = await runner.run(context, ['ls-files', '--stage', '-z', '--full-name', '--', ':/']);
  const failed = [topResult, gitDirResult, index].find((result) => result.exitCode !== 0);
  if (failed !== undefined) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Could not list the submodules of untrusted repository ${label}`,
      { workdir, exitCode: failed.exitCode, stderr: failed.stderr },
    );
  }
  const top = topResult.path;
  const gitDir = gitDirResult.path;
  if (expectedTop !== undefined && top !== expectedTop) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: its core.worktree points at ${top}`,
      { workdir },
    );
  }
  for (const entry of index.stdout.split('\0')) {
    // `<mode> <object> <stage>\t<path>`; mode 160000 is a gitlink (submodule).
    const tab = entry.indexOf('\t');
    if (tab === -1 || !entry.startsWith('160000 ')) {
      continue;
    }
    const subpath = entry.slice(tab + 1);
    const subdir = `${top}/${subpath}`;
    // A submodule that is not checked out is a missing or empty directory.
    if ((await listDirectory(fs, subdir)).length === 0) {
      continue;
    }
    const sublabel = `${label} (submodule ${subpath})`;
    const subContext: ExecutionContext = { type: 'worktree', workdir: subdir };
    const subGitDir = await revParsePath(runner, subContext, ['--absolute-git-dir']);
    if (subGitDir.exitCode !== 0) {
      throw new GitError(
        'UnsafeRepoConfig',
        `Could not open submodule of untrusted repository ${sublabel}`,
        { workdir: subdir, exitCode: subGitDir.exitCode, stderr: subGitDir.stderr },
      );
    }
    // Without a repository of its own, Git finds the superproject: not populated.
    if (subGitDir.path === gitDir) {
      continue;
    }
    await assertDataOnlyRepoConfig(runner, fs, subContext, sublabel, true);
    await assertDataOnlySubmoduleConfigs(runner, fs, subdir, sublabel, subdir);
  }
}

/** The first `fatal:` line of a probe's stderr, without its line ending. */
const FATAL_LINE_PATTERN = /^fatal: [^\r\n]*/m;

/**
 * Opening failed. The `-C` probe usually names the real cause (for example
 * `detected dubious ownership`), while the `--git-dir` probe only reports that `path` is not a
 * Git directory, so the message carries the first probe's `fatal:` line and `firstProbe` keeps
 * its full result. The top-level result is the `--git-dir` probe's when it ran and failed;
 * otherwise (`probeBare: false`, or a Git directory that Git refuses from inside) it is the
 * first probe's.
 */
function notARepository(
  path: string,
  worktreeArgv: string[],
  worktreeResult: RawResult,
  bareResult: RawResult | undefined,
  label = 'Not a git repository',
): GitError {
  const cause = worktreeResult.stderr.match(FATAL_LINE_PATTERN)?.[0];
  // Without a second probe (`probeBare: false`), the top-level result is the first probe's.
  const last = bareResult ?? worktreeResult;
  return new GitError(
    'NonZeroExit',
    `${label}: ${path}${cause === undefined ? '' : ` (${cause})`}`,
    {
      gitDir: path,
      exitCode: last.exitCode,
      ...(last.signal ? { signal: last.signal } : {}),
      stderr: last.stderr,
      firstProbe: {
        argv: ['-C', path, ...worktreeArgv],
        exitCode: worktreeResult.exitCode,
        ...(worktreeResult.signal ? { signal: worktreeResult.signal } : {}),
        stderr: worktreeResult.stderr,
      },
    },
  );
}

/** Spawn error codes for a working directory that is a file or is missing (Node, Bun, Deno). */
const NOT_A_DIRECTORY_PATTERN = /ENOTDIR|not a directory/i;
const NO_SUCH_FILE_PATTERN = /ENOENT|no such file or directory/i;

/**
 * A rooted `path` is also the first probe's working directory, so when it is missing or is not
 * a directory the process cannot start, and the adapter reports it the way it reports a missing
 * Git binary (`spawn git ENOENT`). Report it as Git does for a relative path, which runs without
 * a working directory: `Not a git repository`, with the reason Git's `-C` would give. Returns
 * `undefined` for any other failure (the directory is usable, permission errors, an unknown
 * error code), which then propagates unchanged as `SpawnFailed`.
 */
async function unopenablePath(
  error: unknown,
  path: string,
  fs: FsAdapter,
): Promise<GitError | undefined> {
  if (!(error instanceof GitError) || error.kind !== 'SpawnFailed' || !isRootedPath(path)) {
    return undefined;
  }
  // The message names the program too (Node: `spawn <program> <code>`), which may contain these
  // words: remove that one mention and match the rest.
  const program = error.context.argv?.[0];
  const message = program ? error.message.replace(program, '') : error.message;
  const notADirectory = NOT_A_DIRECTORY_PATTERN.test(message);
  if (!(notADirectory || NO_SUCH_FILE_PATTERN.test(message))) {
    return undefined;
  }
  let reason: string | undefined;
  try {
    // `<path>/.` is reachable only for a directory, so a usable directory means Git itself
    // could not start. A file along the path is ENOTDIR although `path` does not exist.
    if (await fs.exists(`${path}/.`)) {
      return undefined;
    }
    reason = notADirectory
      ? 'Not a directory'
      : (await fs.exists(path))
        ? undefined
        : 'No such file or directory';
  } catch {
    return undefined;
  }
  if (reason === undefined) {
    return undefined;
  }
  return new GitError(
    'NonZeroExit',
    `Not a git repository: ${path} (cannot change to '${path}': ${reason})`,
    {
      ...(error.context.argv ? { argv: error.context.argv } : {}),
      workdir: path,
    },
  );
}

/** Error for a `.git` directory (or a path inside one) opened in untrusted mode. */
function gitDirRefusal(path: string, exitCode: number, stderr: string): GitError {
  return new GitError(
    'NonZeroExit',
    `Not a worktree or bare repository: ${path}. In untrusted mode, open a worktree by its ` +
      'top-level directory, not its .git directory',
    { exitCode, stderr },
  );
}

/**
 * Git implementation
 */
export class GitImpl implements Git {
  private readonly runner: CliRunner;
  private readonly adapters: RuntimeAdapters;
  private cachedVersion: string | null = null;
  public readonly config: GlobalConfigOperations;
  public readonly lfs: GlobalLfsOperations;

  public constructor(options: CreateGitOptions) {
    this.runner = new CliRunner(options.adapters, options);
    registerCommandHost(this, () => ({
      runner: this.runner,
      context: { type: 'global' },
      inRepository: undefined,
    }));
    this.adapters = options.adapters;

    // Initialize global config operations
    this.config = {
      get: this.configGet.bind(this),
      getAll: this.configGetAll.bind(this),
      set: this.configSet.bind(this),
      add: this.configAdd.bind(this),
      unset: this.configUnset.bind(this),
      getRaw: this.configGetRaw.bind(this),
      setRaw: this.configSetRaw.bind(this),
      unsetRaw: this.configUnsetRaw.bind(this),
      list: this.configList.bind(this),
    };

    // Initialize global LFS operations
    this.lfs = {
      install: this.lfsInstall.bind(this),
      uninstall: this.lfsUninstall.bind(this),
      version: this.lfsVersion.bind(this),
    };
  }

  /**
   * Open an existing worktree repository
   * Throws GitError if the repository is bare.
   */
  public async open(path: string, opts?: GitOpenOptions): Promise<WorktreeRepo> {
    const repo = await this.openRaw(path, opts);

    if (!('workdir' in repo)) {
      throw new GitError(
        'NotWorktreeRepo',
        `Expected worktree repository but found bare repository: ${path}`,
        {
          gitDir: path,
        },
      );
    }

    return repo;
  }

  /**
   * Open an existing bare repository
   * Throws GitError if the repository is not bare.
   */
  public async openBare(path: string, opts?: GitOpenOptions): Promise<BareRepo> {
    const repo = await this.openRaw(path, opts);

    if ('workdir' in repo) {
      throw new GitError(
        'NotBareRepo',
        `Expected bare repository but found worktree repository: ${path}`,
        {
          workdir: path,
        },
      );
    }

    return repo;
  }

  /**
   * Open an existing repository without type guarantee
   * Returns either WorktreeRepo or BareRepo depending on the repository type.
   */
  public async openRaw(path: string, opts?: GitOpenOptions): Promise<WorktreeRepo | BareRepo> {
    // A non-boolean value must not silently keep the permissive `--git-dir` fallback.
    if (opts?.probeBare !== undefined && typeof opts.probeBare !== 'boolean') {
      throw new GitArgumentError('open: probeBare must be a boolean');
    }
    // Validates the options before any process starts.
    const runnerOptions = opts ? toCliRunnerOptions(opts) : undefined;
    if (opts?.untrusted === true) {
      const version = await this.version();
      if (compareVersions(version, UNTRUSTED_REPO_MIN_GIT_VERSION) < 0) {
        throw new GitError(
          'UnsupportedGitVersion',
          `untrusted: true needs Git ${UNTRUSTED_REPO_MIN_GIT_VERSION} or later (found ${version})`,
        );
      }
    }

    // Create a runner with custom options if provided
    const repoRunner = runnerOptions ? this.runner.withOptions(runnerOptions) : this.runner;

    // Check if it's a bare repository
    const untrusted = opts?.untrusted === true;
    // Untrusted mode also asks whether `path` is inside a .git directory, which it refuses.
    const worktreeArgv = [
      'rev-parse',
      '--is-bare-repository',
      ...(untrusted ? ['--is-inside-git-dir'] : []),
    ];
    let result: RawResult;
    try {
      result = await repoRunner.run({ type: 'worktree', workdir: path }, worktreeArgv);
    } catch (error) {
      throw (await unopenablePath(error, path, this.adapters.fs)) ?? error;
    }

    if (result.exitCode !== 0) {
      if (opts?.probeBare === false) {
        throw notARepository(path, worktreeArgv, result, undefined);
      }
      // Try as git-dir directly
      const bareResult = await repoRunner.run({ type: 'bare', gitDir: path }, [
        'rev-parse',
        '--is-bare-repository',
      ]);

      if (bareResult.exitCode !== 0) {
        throw notARepository(path, worktreeArgv, result, bareResult);
      }

      if (bareResult.stdout.trim() === 'true') {
        if (opts?.untrusted === true) {
          await assertDataOnlyRepoConfig(
            repoRunner,
            this.adapters.fs,
            { type: 'bare', gitDir: path },
            path,
          );
        }
        return new BareRepoImpl(repoRunner, path, opts);
      }

      if (untrusted) {
        // `safe.bareRepository=explicit` stops `-C <worktree>/.git` on some Git versions.
        throw gitDirRefusal(path, result.exitCode, result.stderr);
      }
      // `path` is a non-bare Git directory (for example `<worktree>/.git`) that the `-C` probe
      // refused, such as for dubious ownership or a `GIT_DIR` in `env` that does not exist.
      // Commands run with `-C <path>` would fail the same way, so do not return a repository.
      throw notARepository(path, worktreeArgv, result, undefined, 'Not an openable repository');
    }

    const [bareLine, insideGitDirLine] = result.stdout.trim().split(/\r?\n/);
    const isBare = bareLine === 'true';
    if (untrusted && !isBare && insideGitDirLine === 'true') {
      throw gitDirRefusal(path, result.exitCode, result.stderr);
    }

    if (untrusted) {
      await assertDataOnlyRepoConfig(
        repoRunner,
        this.adapters.fs,
        isBare ? { type: 'bare', gitDir: path } : { type: 'worktree', workdir: path },
        path,
      );
      if (!isBare) {
        await assertDataOnlySubmoduleConfigs(repoRunner, this.adapters.fs, path, path);
      }
    }

    if (isBare) {
      // For bare repositories, use the path directly as gitDir
      // (git-dir is typically '.' when queried from within a bare repo)
      return new BareRepoImpl(repoRunner, path, opts);
    }

    return new WorktreeRepoImpl(repoRunner, path, opts);
  }

  /**
   * Clone a repository
   */
  public clone(
    url: string,
    path: string,
    opts: CloneOpts & { bare: true } & ExecOpts,
  ): Promise<BareRepo>;
  public clone(
    url: string,
    path: string,
    opts: CloneOpts & { mirror: true } & ExecOpts,
  ): Promise<BareRepo>;
  public clone(
    url: string,
    path: string,
    opts?: CloneOpts & { bare?: false; mirror?: false } & ExecOpts,
  ): Promise<WorktreeRepo>;
  public clone(
    url: string,
    path: string,
    opts?: CloneOpts & ExecOpts,
  ): Promise<WorktreeRepo | BareRepo>;
  public async clone(
    url: string,
    path: string,
    opts?: CloneOpts & ExecOpts,
  ): Promise<WorktreeRepo | BareRepo> {
    // Check operands before option probes can spawn Git.
    const checkedUrl = checkedOperand('clone', 'url', url);
    const checkedPath = checkedOperand('clone', 'path', path);
    // Config keys are checked here too, before any probe.
    const args = buildCloneArgs(opts);
    await this.runner.validateFilterOptions({ type: 'global' }, 'clone', opts, {
      signal: opts?.signal,
    });

    // Add progress flag for progress tracking (from ExecOpts).
    // LFS progress is delivered via stderr too, so enable it for onLfsProgress as well.
    if (opts?.onProgress || opts?.onLfsProgress) {
      args.push('--progress');
    }

    args.push(checkedUrl, checkedPath);

    const destinationExisted = await this.adapters.fs.exists(path);
    const alreadyAborted = opts?.signal?.aborted;
    try {
      await this.runner.runOrThrow({ type: 'global' }, args, {
        signal: opts?.signal,
        onProgress: opts?.onProgress,
        onLfsProgress: opts?.onLfsProgress,
      });
    } catch (error) {
      // Clean up on abort if cleanupOnAbort is true (default)
      if (
        error instanceof GitError &&
        error.kind === 'Aborted' &&
        opts?.cleanupOnAbort !== false &&
        !destinationExisted &&
        !alreadyAborted
      ) {
        await this.adapters.fs.deleteDirectory(path);
      }
      throw error;
    }

    // Return the appropriate repo type
    if (opts?.bare || opts?.mirror) {
      return new BareRepoImpl(this.runner, path);
    }

    return new WorktreeRepoImpl(this.runner, path);
  }

  /**
   * Initialize a new repository
   */
  public init(path: string, opts: InitOpts & { bare: true } & ExecOpts): Promise<BareRepo>;
  public init(path: string, opts?: InitOpts & { bare?: false } & ExecOpts): Promise<WorktreeRepo>;
  public init(path: string, opts?: InitOpts & ExecOpts): Promise<WorktreeRepo | BareRepo>;
  public async init(path: string, opts?: InitOpts & ExecOpts): Promise<WorktreeRepo | BareRepo> {
    validateOptions('init', opts);
    if (path === '') {
      throw new GitArgumentError('init: path must not be empty; Git cannot create an empty path.');
    }
    const args = ['init'];

    // Quiet mode
    if (opts?.quiet) {
      args.push('--quiet');
    }

    // Repository type
    if (opts?.bare) {
      args.push('--bare');
    }

    // Template
    // An empty template is forwarded: Git then copies no templates, unlike the default.
    if (opts?.template !== undefined) {
      args.push('--template', opts.template);
    }

    // Sharing
    if (opts?.shared !== undefined) {
      if (typeof opts.shared === 'boolean') {
        if (opts.shared) {
          args.push('--shared');
        }
      } else if (typeof opts.shared === 'number') {
        args.push(`--shared=${opts.shared.toString(8)}`);
      } else {
        args.push(`--shared=${opts.shared}`);
      }
    }

    // Initial branch (Git 2.28+)
    // Checked before the version gate (which may run git --version): Git < 2.28 sets the branch
    // with symbolic-ref below, and Git refuses an empty separate git dir in every version.
    // Read once so a caller mutating opts during an await cannot bypass the checks.
    const initialBranch = opts?.initialBranch;
    const separateGitDir = opts?.separateGitDir;
    if (initialBranch !== undefined) {
      checkedOptionValue('init', 'initialBranch', initialBranch);
    }
    if (separateGitDir !== undefined) {
      checkedOptionValue('init', 'separateGitDir', separateGitDir);
    }
    if (initialBranch && (await this.supportsInitialBranch())) {
      args.push('--initial-branch', initialBranch);
    }

    // Object format
    if (opts?.objectFormat) {
      args.push('--object-format', opts.objectFormat);
    }

    // Separate git dir
    if (separateGitDir !== undefined) {
      args.push('--separate-git-dir', separateGitDir);
    }

    args.push(checkedOperand('init', 'path', path));

    const destinationExisted = await this.adapters.fs.exists(path);
    const alreadyAborted = opts?.signal?.aborted;
    try {
      await this.runner.runOrThrow({ type: 'global' }, args, {
        signal: opts?.signal,
        onProgress: opts?.onProgress,
      });

      // For Git < 2.28, manually set initial branch if requested
      if (initialBranch && !(await this.supportsInitialBranch())) {
        const context = opts?.bare
          ? { type: 'bare' as const, gitDir: path }
          : { type: 'worktree' as const, workdir: path };
        await this.runner.runOrThrow(
          context,
          ['symbolic-ref', 'HEAD', `refs/heads/${initialBranch}`],
          {
            signal: opts?.signal,
          },
        );
      }
    } catch (error) {
      // Clean up on abort if cleanupOnAbort is true (default)
      if (
        error instanceof GitError &&
        error.kind === 'Aborted' &&
        opts?.cleanupOnAbort !== false &&
        !destinationExisted &&
        !alreadyAborted
      ) {
        await this.adapters.fs.deleteDirectory(path);
      }
      throw error;
    }

    if (opts?.bare) {
      return new BareRepoImpl(this.runner, path);
    }

    return new WorktreeRepoImpl(this.runner, path);
  }

  /**
   * List references in a remote repository
   */
  public async lsRemote(url: string, opts?: LsRemoteOpts & ExecOpts): Promise<LsRemoteResult> {
    validateOptions('lsRemote', opts);
    const args = ['ls-remote'];

    // Ref type filters
    if (opts?.heads) {
      args.push('--heads');
    }

    if (opts?.tags) {
      args.push('--tags');
    }

    if (opts?.refs) {
      args.push('--refs');
    }

    // New options

    if (opts?.sort !== undefined) {
      args.push('--sort', checkedRefSortKey('lsRemote', opts.sort));
    }

    args.push(checkedOperand('lsRemote', 'url', url));

    const result = await this.runner.runOrThrow({ type: 'global' }, args, {
      signal: opts?.signal,
      onProgress: opts?.onProgress,
    });

    const refs = parseLsRemote(result.stdout);

    return { refs };
  }

  /**
   * Get git version
   */
  public async version(opts?: ExecOpts): Promise<string> {
    if (this.cachedVersion) {
      return this.cachedVersion;
    }

    const result = await this.runner.runOrThrow({ type: 'global' }, ['--version'], {
      signal: opts?.signal,
    });

    // Parse "git version X.Y.Z" format
    const match = result.stdout.match(GIT_VERSION_REGEX);
    const version = match?.[1] ?? result.stdout.trim();

    this.cachedVersion = version;
    return version;
  }

  /**
   * Check if Git version supports --initial-branch option (Git 2.28+)
   */
  private async supportsInitialBranch(): Promise<boolean> {
    const version = await this.version();
    return compareVersions(version, '2.28.0') >= 0;
  }

  /** Execute a raw Git command without typed argument validation. */
  public async raw(argv: string[], opts?: RawExecOpts): Promise<RawResult> {
    const { throwOnNonZero, runOpts } = splitRawOpts(opts);
    return throwOnNonZero
      ? await this.runner.runOrThrow({ type: 'global' }, argv, runOpts)
      : await this.runner.run({ type: 'global' }, argv, runOpts);
  }

  // ==========================================================================
  // Global Config Operations
  // ==========================================================================

  /**
   * Get a typed global config value
   */
  private async configGet<K extends ConfigKey>(
    key: K,
    opts?: ExecOpts,
  ): Promise<ConfigSchema[K] | undefined> {
    const values = await readTypedConfig(this.runner, { type: 'global' }, key, opts);
    return values.at(-1);
  }

  /**
   * Get all values for a typed multi-valued global config key
   */
  private async configGetAll<K extends ConfigKey>(
    key: K,
    opts?: ExecOpts,
  ): Promise<ConfigSchema[K][]> {
    return readTypedConfig(this.runner, { type: 'global' }, key, opts, true);
  }

  /**
   * Set a typed global config value
   */
  private async configSet<K extends ConfigKey>(
    key: K,
    value: ConfigSchema[K],
    opts?: ExecOpts,
  ): Promise<void> {
    await this.runner.runOrThrow(
      { type: 'global' },
      ['config', '--global', '--', checkedConfigKey('config.set', 'key', key), String(value)],
      {
        signal: opts?.signal,
      },
    );
  }

  /**
   * Add a value to a typed multi-valued global config key
   */
  private async configAdd<K extends ConfigKey>(
    key: K,
    value: ConfigSchema[K],
    opts?: ExecOpts,
  ): Promise<void> {
    await this.runner.runOrThrow(
      { type: 'global' },
      [
        'config',
        '--global',
        '--add',
        '--',
        checkedConfigKey('config.add', 'key', key),
        String(value),
      ],
      { signal: opts?.signal },
    );
  }

  /**
   * Unset a typed global config value
   */
  private async configUnset<K extends ConfigKey>(key: K, opts?: ExecOpts): Promise<void> {
    await this.runner.runOrThrow(
      { type: 'global' },
      ['config', '--global', '--unset', checkedConfigKey('config.unset', 'key', key)],
      {
        signal: opts?.signal,
      },
    );
  }

  /**
   * Get a raw global config value (for arbitrary keys)
   */
  private configGetRaw(
    key: string,
    opts: ConfigGetOpts & { all: true } & ExecOpts,
  ): Promise<string[]>;
  private configGetRaw(
    key: string,
    opts?: ConfigGetOpts & { all?: false } & ExecOpts,
  ): Promise<string | undefined>;
  private configGetRaw(
    key: string,
    opts?: ConfigGetOpts & ExecOpts,
  ): Promise<string | string[] | undefined>;
  private async configGetRaw(
    key: string,
    opts?: ConfigGetOpts & ExecOpts,
  ): Promise<string | string[] | undefined> {
    return readConfig(this.runner, { type: 'global' }, key, opts);
  }

  /**
   * Set a raw global config value (for arbitrary keys)
   */
  private async configSetRaw(
    key: string,
    value: string,
    opts?: ConfigSetOpts & ExecOpts,
  ): Promise<void> {
    const args = ['config', '--global'];

    if (opts?.add) {
      args.push('--add');
    }

    args.push('--', checkedConfigKey('config.setRaw', 'key', key), value);

    await this.runner.runOrThrow({ type: 'global' }, args, {
      signal: opts?.signal,
    });
  }

  /**
   * Unset a raw global config value (for arbitrary keys)
   */
  private async configUnsetRaw(key: string, opts?: ExecOpts): Promise<void> {
    await this.runner.runOrThrow(
      { type: 'global' },
      ['config', '--global', '--unset', checkedConfigKey('config.unsetRaw', 'key', key)],
      {
        signal: opts?.signal,
      },
    );
  }

  /**
   * List all global config values
   */
  private async configList(opts?: GlobalConfigListOpts & ExecOpts): Promise<ConfigEntry[]> {
    return listConfig(this.runner, { type: 'global' }, opts);
  }

  // ==========================================================================
  // Global LFS Operations
  // ==========================================================================

  /**
   * Install Git LFS hooks globally
   */
  private async lfsInstall(opts?: GlobalLfsInstallOpts & ExecOpts): Promise<void> {
    const args = ['lfs', 'install'];

    if (opts?.force) {
      args.push('--force');
    }

    if (opts?.system) {
      args.push('--system');
    }

    if (opts?.skipSmudge) {
      args.push('--skip-smudge');
    }

    if (opts?.skipRepo) {
      args.push('--skip-repo');
    }

    if (opts?.manual) {
      args.push('--manual');
    }

    await this.runner.runOrThrow({ type: 'global' }, args, {
      signal: opts?.signal,
    });
  }

  /**
   * Uninstall Git LFS hooks globally
   */
  private async lfsUninstall(opts?: GlobalLfsUninstallOpts & ExecOpts): Promise<void> {
    const args = ['lfs', 'uninstall'];

    if (opts?.system) {
      args.push('--system');
    }

    if (opts?.skipRepo) {
      args.push('--skip-repo');
    }

    await this.runner.runOrThrow({ type: 'global' }, args, {
      signal: opts?.signal,
    });
  }

  /**
   * Get Git LFS version
   */
  private async lfsVersion(opts?: ExecOpts): Promise<string> {
    const result = await this.runner.runOrThrow({ type: 'global' }, ['lfs', 'version'], {
      signal: opts?.signal,
    });

    return parseLfsVersion(result.stdout);
  }
}

/**
 * Create a new Git instance (synchronous, no version check)
 *
 * @param options - Creation options including runtime adapters
 * @returns Git instance
 * @deprecated Use createGit instead for version checking
 */
export function createGitSync(options: CreateGitOptions): Git {
  return new GitImpl(options);
}

/**
 * Create a new Git instance with optional version check
 *
 * @param options - Creation options including runtime adapters
 * @returns Git instance
 * @throws GitError with kind 'UnsupportedGitVersion' if Git version is below minimum
 */
export async function createGit(options: CreateGitOptions): Promise<Git> {
  const git = new GitImpl(options);

  if (!options.skipVersionCheck) {
    const versionString = await git.version();
    const minVersion = options.useLegacyVersion ? LEGACY_GIT_VERSION : MIN_GIT_VERSION;
    if (compareVersions(versionString, minVersion) < 0) {
      throw new GitError(
        'UnsupportedGitVersion',
        `Git version ${versionString} is not supported. Minimum required version is ${minVersion}.`,
        {},
      );
    }
  }

  return git;
}
