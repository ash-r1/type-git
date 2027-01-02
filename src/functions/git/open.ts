import type { FsAdapter, RuntimeAdapters } from '../../core/adapters.js';
import type { GitContext } from '../../core/context.js';
import { hasNotRepository } from '../../core/error-states.js';
import type { BareRepo, WorktreeRepo } from '../../core/repo.js';
import {
  type ExecutionContext,
  GitArgumentError,
  GitError,
  type GitOpenOptions,
  type RawResult,
} from '../../core/types.js';
import {
  parseScopedConfigList,
  type ScopedConfigEntry,
  UNTRUSTED_REPO_MIN_GIT_VERSION,
  unsafeRepoConfigKeys,
  untrustedRepoConfigOverrides,
} from '../../core/untrusted-repo.js';
import { snapshotCredential } from '../../internal/credential-plan.js';
import { optionKeys, snapshotOptions } from '../../internal/options-snapshot.js';
import {
  checkedLfsMode,
  contextRunner,
  createBareRepo,
  createWorktreeRepo,
} from '../../internal/repo-state.js';
import { compareVersions, gitVersionFromOutput } from '../../internal/version.js';
import {
  type CliRunner,
  type CliRunnerOptions,
  cliRunnerInternals,
  isRootedPath,
} from '../../runner/cli-runner.js';

const GIT_OPEN_OPTION_KEYS = optionKeys<GitOpenOptions>({
  home: true,
  ignoreSystemConfig: true,
  literalPathspecs: true,
  credentialHelper: true,
  env: true,
  inheritEnv: true,
  localizedMessages: true,
  pathPrefix: true,
  credential: true,
  lfs: true,
  untrusted: true,
  probeBare: true,
  signal: true,
});

/**
 * Remove the line break Git prints after a path. A POSIX path may end in a carriage return, so it
 * is removed only on Windows, where a path cannot contain one.
 */
function stripLineBreak(output: string): string {
  const line = output.endsWith('\n') ? output.slice(0, -1) : output;
  return process.platform === 'win32' && line.endsWith('\r') ? line.slice(0, -1) : line;
}

/** Directory entry names, failing as `CapabilityMissing` when the adapter cannot list them. */
async function listDirectory(fs: RuntimeAdapters['fs'], dirPath: string): Promise<string[]> {
  if (fs.readDirectory === undefined) {
    throw new GitError(
      'CapabilityMissing',
      'the untrusted open functions need a file system adapter that implements readDirectory',
    );
  }
  return await fs.readDirectory(dirPath);
}

// Deno reports a missing working directory as `No such cwd '<path>'`.
const NO_SUCH_FILE_PATTERN = /ENOENT|no such file or directory|no such cwd/i;

/**
 * Spawn error codes for a working directory that is a file or is missing (Node, Bun, Deno).
 * Deno says `cwd is not a directory`, on Windows too.
 */
const NOT_A_DIRECTORY_PATTERN = /ENOTDIR|not a directory/i;

/** Spawn error codes for a working directory the process may not enter (Node, Bun, Deno). */
const PERMISSION_DENIED_PATTERN = /EACCES|permission denied/i;

/** A `/` or `\\` in a program name. */
const PATH_SEPARATOR_PATTERN = /[\\/]/;

/** Characters that a regular expression reads as syntax. */
const REGEXP_SPECIAL_PATTERN = /[.*+?^${}()|[\]\\]/g;

/** The first `fatal:` line of a probe's stderr, without its line ending. */
const FATAL_LINE_PATTERN = /^fatal: [^\r\n]*/m;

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
 * Refuse a repository whose own configuration can make Git run a program (untrusted mode).
 * `label` names the repository in messages. A submodule's Git directory sets `core.worktree`,
 * which `allowWorktree` accepts; the caller then checks where it points.
 *
 * Git also reads a remote that the configuration does not define from the legacy
 * `$GIT_COMMON_DIR/remotes/<name>` and `branches/<name>` files, whose URLs this check cannot see,
 * so a repository with any entry there is refused too, as is one whose `rebase-merge`,
 * `rebase-apply` or `sequencer` directory (of any of its worktrees) is not empty.
 */
async function assertDataOnlyRepoConfig(
  runner: CliRunner,
  fs: RuntimeAdapters['fs'],
  context: Exclude<ExecutionContext, { type: 'global' }>,
  label: string,
  allowWorktree = false,
  depth = 0,
  budget: ModuleWalkBudget = newModuleWalkBudget(),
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
  const ownEntries = parseScopedConfigList(result.stdout).filter(
    (entry) => entry.scope === 'local' || entry.scope === 'worktree',
  );
  const unsafe = unsafeRepoConfigKeys(ownEntries).filter(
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

  // An operation in progress keeps its instructions in these directories, and `--continue` runs
  // them: a rebase todo list can hold `exec` lines, which run commands. The directories of this
  // worktree are checked, and those of every linked worktree below the common directory, since
  // a handle can reach a linked worktree without opening it (worktreeMove).
  const stateDirs: string[] = [];
  for (const name of OPERATION_STATE_DIRS) {
    stateDirs.push(await locatedGitPath(runner, context, label, where, ['--git-path', name]));
  }
  const commonDir = await locatedGitPath(runner, context, label, where, ['--git-common-dir']);
  const commonEntries = await listDirectory(fs, commonDir);
  // A Git directory always holds HEAD: an empty listing means the file system adapter does not
  // see the path Git printed, and the directories below could not be checked.
  if (commonEntries.length === 0) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: ${commonDir} cannot be read, so its contents ` +
        'cannot be checked',
      where,
    );
  }
  for (const name of OPERATION_STATE_DIRS) {
    stateDirs.push(`${commonDir}/${name}`);
  }
  const worktrees = `${commonDir}/worktrees`;
  // With `extensions.worktreeConfig`, each worktree also reads its own `config.worktree`, which
  // `config --list` shows only for this worktree.
  // A leftover below `worktrees` reads no shared configuration (`readsShared` false).
  const worktreeConfigs = [{ file: `${commonDir}/config.worktree`, readsShared: true }];
  const worktreeIds: string[] = [];
  for (const id of await listDirectory(fs, worktrees)) {
    refuseUndecodable(id, label, where);
    // Git skips an entry that is not a worktree's directory, such as a stray file.
    const adminEntries = await listDirectory(fs, `${worktrees}/${id}`);
    if (adminEntries.length === 0) {
      continue;
    }
    worktreeIds.push(id);
    for (const name of OPERATION_STATE_DIRS) {
      stateDirs.push(`${worktrees}/${id}/${name}`);
    }
    // An entry without a `commondir` file that Git does not accept as a Git directory is a
    // leftover that `git worktree prune` would remove; its other contents are still checked. One
    // that Git accepts is a repository of its own, and the check below refuses it. Names are
    // compared ignoring case, as a file system that ignores case opens them.
    const hasCommonDir = adminEntries.some((entry) => entry.toLowerCase() === 'commondir');
    const isGitDir = hasCommonDir || (await isGitDirectory(runner, `${worktrees}/${id}`));
    // Only a Git directory reads the shared configuration; a leftover is checked only for a
    // `config.worktree` it holds.
    const hasOwnConfig = adminEntries.some((entry) => entry.toLowerCase() === 'config.worktree');
    if (isGitDir || hasOwnConfig) {
      worktreeConfigs.push({ file: `${worktrees}/${id}/config.worktree`, readsShared: isGitDir });
    }
    if (isGitDir) {
      await assertSharedCommonDir(runner, `${worktrees}/${id}`, commonDir, label, where);
    }
  }
  for (const dir of stateDirs) {
    if ((await listDirectory(fs, dir)).length > 0) {
      throw new GitError(
        'UnsafeRepoConfig',
        `Refusing untrusted repository ${label}: ${dir} is not empty (an operation is in progress)`,
        where,
      );
    }
  }
  for (const { file, readsShared } of worktreeConfigs) {
    await assertDataOnlyConfigFile(runner, fs, context, file, label, where, {
      allowWorktree,
      ownEntries: readsShared ? ownEntries : [],
    });
  }
  // The Git directories of submodules, checked out or not: `submodule update` checks a submodule
  // out with the configuration of its Git directory.
  // A linked worktree keeps the Git directories of its own submodules below its administrative
  // directory.
  // The opened worktree's own Git directory is included even when it is not registered there.
  const ownModules = await locatedGitPath(runner, context, label, where, ['--git-path', 'modules']);
  const moduleRoots = [
    ...new Set([
      `${commonDir}/modules`,
      ownModules,
      ...worktreeIds.map((id) => `${worktrees}/${id}/modules`),
    ]),
  ];
  for (const root of moduleRoots) {
    // A checked-out submodule's Git directory is reached by the walk and again from the worktree.
    if (budget.seen.has(root)) {
      continue;
    }
    budget.seen.add(root);
    // A submodule named `.` keeps its Git directory in `modules` itself.
    const rootEntries = await listDirectory(fs, root);
    if (
      rootEntries.some((entry) => entry.toLowerCase() === 'head') &&
      (await isGitDirectory(runner, root)) &&
      !budget.seen.has(`git:${root}`)
    ) {
      budget.seen.add(`git:${root}`);
      spendGitDir(budget, label, where);
      await assertDataOnlyRepoConfig(
        runner.withOptions({ env: { GIT_WORK_TREE: root } }),
        fs,
        { type: 'bare', gitDir: root },
        `${label} (submodule .)`,
        true,
        depth + 1,
        budget,
      );
    }
    await assertDataOnlyModuleDirs(runner, fs, root, label, where, depth, '', budget);
  }
}

/** Whether Git accepts `path` as a Git directory. */
async function isGitDirectory(runner: CliRunner, path: string): Promise<boolean> {
  // GIT_WORK_TREE keeps Git from changing into a `core.worktree` that may no longer exist.
  const result = await revParsePath(
    runner.withOptions({ env: { GIT_WORK_TREE: path } }),
    { type: 'bare', gitDir: path },
    ['--git-dir'],
  );
  return result.exitCode === 0;
}

/** The directories a check of submodule Git directories may still list. */
interface ModuleWalkBudget {
  left: number;
  /** The Git directories it may still check, each of which runs several Git commands. */
  gitDirsLeft: number;
  /** The `modules` roots walked and Git directories checked, so none is checked twice. */
  readonly seen: Set<string>;
}

/** How many submodule Git directories the check may run Git in. */
const MAX_MODULE_GIT_DIRS = 256;

/** Count one more listing below `modules`, or refuse when there are too many. */
function spendListing(
  budget: ModuleWalkBudget,
  label: string,
  where: { gitDir: string } | { workdir: string },
): void {
  budget.left -= 1;
  if (budget.left < 0) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: more than ${MAX_MODULE_DIRS} directories below ` +
        'its modules directories, so they cannot all be checked',
      where,
    );
  }
}

/** A new allowance for one untrusted open, shared by every check it runs. */
function newModuleWalkBudget(): ModuleWalkBudget {
  return { left: MAX_MODULE_DIRS, gitDirsLeft: MAX_MODULE_GIT_DIRS, seen: new Set() };
}

/** Count one more Git directory to check, or refuse when there are too many. */
function spendGitDir(
  budget: ModuleWalkBudget,
  label: string,
  where: { gitDir: string } | { workdir: string },
): void {
  budget.gitDirsLeft -= 1;
  if (budget.gitDirsLeft < 0) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: more than ${MAX_MODULE_GIT_DIRS} submodule Git ` +
        'directories, so they cannot all be checked',
      where,
    );
  }
}

/**
 * How many directories the walk below `modules` may list in all. Symbolic links can make a few
 * directories reach each other many times over, so the depth limit alone does not bound the walk.
 */
const MAX_MODULE_DIRS = 10_000;

/** How deep submodule Git directories may nest below `modules` (names with `/` count each part). */
const MAX_MODULE_DEPTH = 32;

/**
 * Refuse a linked worktree whose administrative directory names another common directory in its
 * `commondir` file: commands run in that worktree would read that repository's configuration.
 */
async function assertSharedCommonDir(
  runner: CliRunner,
  adminDir: string,
  commonDir: string,
  label: string,
  where: { gitDir: string } | { workdir: string },
): Promise<void> {
  // GIT_WORK_TREE keeps Git from changing into a `core.worktree` that may no longer exist.
  const located = await revParsePath(
    runner.withOptions({ env: { GIT_WORK_TREE: adminDir } }),
    { type: 'bare', gitDir: adminDir },
    ['--path-format=absolute', '--git-common-dir'],
  );
  if (located.exitCode !== 0 || located.path !== commonDir) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: the linked worktree ${adminDir} does not use ` +
        `${commonDir} as its common directory`,
      { ...where, exitCode: located.exitCode, stderr: located.stderr },
    );
  }
}

/**
 * Refuse the configuration one worktree reads, the shared entries with its `config.worktree`
 * (`file`, which may be missing), when it sets keys that are not data-only: a key that names a
 * remote is accepted only when that worktree's own view defines the remote. For a leftover,
 * which reads no shared configuration, `ownEntries` is empty and only the file is checked.
 */
async function assertDataOnlyConfigFile(
  runner: CliRunner,
  fs: RuntimeAdapters['fs'],
  context: Exclude<ExecutionContext, { type: 'global' }>,
  file: string,
  label: string,
  where: { gitDir: string } | { workdir: string },
  { allowWorktree, ownEntries }: { allowWorktree: boolean; ownEntries: ScopedConfigEntry[] },
): Promise<void> {
  // Decided from the directory listing, which the untrusted checks already rely on, ignoring
  // case as a file system that ignores case opens the file.
  const slash = file.lastIndexOf('/');
  const name = file.slice(slash + 1).toLowerCase();
  const listing = await listDirectory(fs, file.slice(0, slash));
  let entries: ScopedConfigEntry[] = [];
  if (listing.some((entry) => entry.toLowerCase() === name)) {
    const result = await runner.run(context, [
      'config',
      '--file',
      file,
      '--list',
      '-z',
      '--show-scope',
    ]);
    if (result.exitCode !== 0) {
      throw new GitError(
        'UnsafeRepoConfig',
        `Could not read the configuration of untrusted repository ${label}: ${file}`,
        { ...where, exitCode: result.exitCode, stderr: result.stderr },
      );
    }
    // Git reports a file named by --file as scope `command`; it is a worktree's own configuration.
    entries = parseScopedConfigList(result.stdout).map((entry) => ({
      ...entry,
      scope: 'worktree',
    }));
  }
  // Each worktree reads the shared configuration and its own `config.worktree`, not the
  // `config.worktree` of the worktree that was opened, so a shared key that names a remote only
  // the opened worktree defines is refused here too.
  const shared = ownEntries.filter((entry) => entry.scope === 'local');
  const unsafe = unsafeRepoConfigKeys([...shared, ...entries]).filter(
    (key) => !(allowWorktree && key.toLowerCase() === 'core.worktree'),
  );
  if (unsafe.length > 0) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: the configuration that the worktree of ${file} ` +
        `reads sets keys that are not data-only: ${unsafe.join(', ')}`,
      where,
    );
  }
}

/**
 * Apply {@link assertDataOnlyRepoConfig} to every Git directory below `dir` (a `modules`
 * directory). A submodule name may contain `/`, so a directory without `HEAD` is searched too.
 * The inside of a Git directory is not searched (only its own `modules`): a Git directory placed
 * there under another submodule's name, such as `<name>/hooks/x`, is not checked, since walking
 * every file of every submodule's objects and refs would refuse ordinary repositories.
 */
async function assertDataOnlyModuleDirs(
  runner: CliRunner,
  fs: RuntimeAdapters['fs'],
  dir: string,
  label: string,
  where: { gitDir: string } | { workdir: string },
  depth: number,
  prefix: string,
  budget: ModuleWalkBudget,
): Promise<void> {
  spendListing(budget, label, where);
  const names = await listDirectory(fs, dir);
  if (names.length > 0 && depth >= MAX_MODULE_DEPTH) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: submodule Git directories nest deeper than ` +
        `${MAX_MODULE_DEPTH} levels below ${dir}`,
      where,
    );
  }
  for (const name of names) {
    refuseUndecodable(name, label, where);
    const path = `${dir}/${name}`;
    spendListing(budget, label, where);
    const entries = await listDirectory(fs, path);
    // Git decides whether a directory with a HEAD entry is a Git directory: the entry may differ
    // in case on a file system that ignores case, be a symbolic link to a ref, or be the
    // directory of a submodule named `<dir>/HEAD`.
    const isGitDir =
      entries.some((entry) => entry.toLowerCase() === 'head') &&
      (await isGitDirectory(runner, path));
    if (isGitDir) {
      if (!budget.seen.has(`git:${path}`)) {
        budget.seen.add(`git:${path}`);
        spendGitDir(budget, label, where);
        // GIT_WORK_TREE keeps Git from changing into the submodule's `core.worktree`, which is
        // missing once the submodule is removed from the worktree.
        await assertDataOnlyRepoConfig(
          runner.withOptions({ env: { GIT_WORK_TREE: path } }),
          fs,
          { type: 'bare', gitDir: path },
          `${label} (submodule ${prefix}${name})`,
          true,
          depth + 1,
          budget,
        );
      }
    } else if (entries.length > 0) {
      await assertDataOnlyModuleDirs(
        runner,
        fs,
        path,
        label,
        where,
        depth + 1,
        `${prefix}${name}/`,
        budget,
      );
    }
  }
}

/** The directories in which a rebase, `am`, cherry-pick or revert keeps its state. */
const OPERATION_STATE_DIRS = ['rebase-merge', 'rebase-apply', 'sequencer'] as const;

/** An absolute path that `git rev-parse --path-format=absolute <query>` prints, or throw. */
async function locatedGitPath(
  runner: CliRunner,
  context: Exclude<ExecutionContext, { type: 'global' }>,
  label: string,
  where: { gitDir: string } | { workdir: string },
  query: string[],
): Promise<string> {
  const located = await revParsePath(runner, context, ['--path-format=absolute', ...query]);
  if (located.exitCode !== 0) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Could not locate the Git directory of untrusted repository ${label}`,
      { ...where, exitCode: located.exitCode, stderr: located.stderr },
    );
  }
  refuseUndecodable(located.path, label, where);
  return located.path;
}

/**
 * Refuse a path or name that holds U+FFFD, as one that did not decode as UTF-8 does. Such a name
 * cannot be passed back to the file system unchanged, so a check of the directory it names would
 * read a different, missing directory and pass. A name that really contains U+FFFD is refused too.
 */
function refuseUndecodable(
  name: string,
  label: string,
  where: { gitDir: string } | { workdir: string },
): void {
  if (name.includes('\uFFFD')) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: ${JSON.stringify(name)} contains U+FFFD (a name ` +
        'that is not valid UTF-8 reads that way), so its contents cannot be checked',
      where,
    );
  }
}

/**
 * The variables `git rev-parse --local-env-vars` lists (Git 2.43 and 2.56.1; older releases also
 * list `GIT_INTERNAL_SUPER_PREFIX`), except the config overrides `GIT_CONFIG_PARAMETERS` and
 * `GIT_CONFIG_COUNT`, which Git passes on to submodules, and `GIT_PREFIX`, which Git sets for
 * shell aliases and does not read. They make Git read another repository, configuration, index or
 * object set than the one at the opened path, and Git clears them when it enters a submodule, so
 * the checks of untrusted mode would read other files than the commands that follow.
 */
const REPOSITORY_ENV = [
  'GIT_DIR',
  'GIT_COMMON_DIR',
  'GIT_WORK_TREE',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_CONFIG',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NO_REPLACE_OBJECTS',
  'GIT_REPLACE_REF_BASE',
  'GIT_GRAFT_FILE',
  'GIT_SHALLOW_FILE',
  'GIT_INTERNAL_SUPER_PREFIX',
] as const;

/** Refuse an untrusted open whose environment (inherited or set) redirects the repository. */
function assertNoRepositoryEnv(runner: CliRunner, label: string): void {
  // Only Windows treats variable names case-insensitively.
  const fold = process.platform === 'win32' ? (k: string) => k.toUpperCase() : (k: string) => k;
  const names = new Set(Object.keys(cliRunnerInternals(runner).gitEnv()).map(fold));
  const set = REPOSITORY_ENV.filter((name) => names.has(name));
  if (set.length > 0) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: the environment sets ${set.join(', ')}, which ` +
        'would make Git read other files than the ones checked',
    );
  }
}

/** Error for a `.git` directory (or a path inside one) opened in untrusted mode. */
function gitDirRefusal(path: string, exitCode: number, stderr: string, untrusted = true): GitError {
  return new GitError(
    'NonZeroExit',
    `Not a worktree or bare repository: ${path}. ` +
      `${untrusted ? 'In untrusted mode, open' : 'Open'} ` +
      'a worktree by its top-level directory, not its .git directory',
    { exitCode, stderr },
  );
}

/**
 * A rooted `path` is also the first probe's working directory, so when it is missing, is not
 * a directory, or may not be entered, the process cannot start, and the adapter reports it the
 * way it reports a missing Git binary (`spawn git ENOENT`) or one it may not run
 * (`spawn git EACCES`). Report it as Git does for a relative path, which runs without a working
 * directory: `cannot change to '<path>': <reason>`, the reason Git's `-C` would give (`category`
 * `permission` for `Permission denied`). Returns `undefined` for any other failure (the directory
 * is usable, an unknown error code), which then propagates unchanged as `SpawnFailed`.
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
  let message = error.message;
  if (program && !PATH_SEPARATOR_PATTERN.test(program)) {
    // On Windows the Node and Bun adapters spawn the absolute path they found on PATH, which the
    // message names instead (`spawn C:\\...\\git.exe ENOENT`): remove that path first.
    const name = program.replace(REGEXP_SPECIAL_PATTERN, '\\$&');
    const resolved = new RegExp(`(?:[A-Za-z]:|\\\\\\\\)[^'"]*\\\\${name}(?:\\.(?:com|exe))?`, 'i');
    message = message.replace(resolved, '');
  }
  message = program ? message.replace(program, '') : message;
  const notADirectory = NOT_A_DIRECTORY_PATTERN.test(message);
  const permissionDenied = !notADirectory && PERMISSION_DENIED_PATTERN.test(message);
  if (!(notADirectory || permissionDenied || NO_SUCH_FILE_PATTERN.test(message))) {
    return undefined;
  }
  let reason: string | undefined;
  try {
    // `<path>/.` is reachable only for a directory that may be entered. A file along the path is
    // ENOTDIR although `path` does not exist.
    if (!(await fs.exists(`${path}/.`))) {
      if (notADirectory) {
        reason = 'Not a directory';
      } else if (await fs.exists(path)) {
        // A directory that may not be entered; a Git binary that may not run leaves `<path>/.`
        // reachable and is not reported here.
        reason = permissionDenied ? 'Permission denied' : undefined;
      } else {
        reason = permissionDenied ? undefined : 'No such file or directory';
      }
    }
  } catch {
    return undefined;
  }
  if (reason !== undefined) {
    return changeDirectoryError(error, path, reason);
  }
  if (permissionDenied) {
    return undefined;
  }
  // `path` exists. Either Git itself could not start, or `path` is a file that the checks above
  // cannot tell from a directory: Windows reports a file used as the working directory as
  // ENOENT, and resolves `<path>/.` to `path` itself.
  return await changeDirectoryRefusal(error, path, fs);
}

/** `cannot change to '<path>': <reason>`, as Git's `-C` words it, for a spawn failure. */
function changeDirectoryError(error: GitError, path: string, reason: string): GitError {
  return new GitError(
    'NonZeroExit',
    `cannot change to '${path}': ${reason}`,
    {
      ...(error.context.argv ? { argv: error.context.argv } : {}),
      workdir: path,
    },
    reason === 'Permission denied' ? 'permission' : 'unknown',
  );
}

/**
 * `path` exists but could not be the probe's working directory. Without starting another Git
 * process or reading `path`, tell a file (which Git's `-C` would refuse with `cannot change to
 * '<path>': Not a directory`) from a directory (then Git itself could not start, and the spawn
 * failure propagates unchanged). Returns `undefined` when the adapter has no `isDirectory`, or
 * `path` is a directory.
 */
async function changeDirectoryRefusal(
  error: GitError,
  path: string,
  fs: FsAdapter,
): Promise<GitError | undefined> {
  if (fs.isDirectory === undefined) {
    return undefined;
  }
  try {
    if (await fs.isDirectory(path)) {
      return undefined;
    }
  } catch {
    return undefined;
  }
  return changeDirectoryError(error, path, 'Not a directory');
}

/** Git's refusal of a working directory it may not enter (`git -C <path>`). */
const PERMISSION_DENIED_CHDIR_PATTERN = /^fatal: cannot change to '.*': Permission denied\r?$/m;

/**
 * The message of a failed open. It starts `Not a git repository: <path> (<fatal: line>)` only
 * when Git said so (see `GitError.isNotRepository()`); otherwise Git's reason leads, without
 * `fatal: `, followed by `(opening <path>)` unless it is `cannot change to '<path>': ...`
 * (`bad boolean config value 'x' for 'core.filemode' (opening /srv/repo)`). Without a `fatal:`
 * line, it names the exit code or the signal. A `label` replaces that choice.
 */
function openFailureMessage(path: string, result: RawResult, label: string | undefined): string {
  const cause = result.stderr.match(FATAL_LINE_PATTERN)?.[0];
  if (label !== undefined) {
    return `${label}: ${path}${cause === undefined ? '' : ` (${cause})`}`;
  }
  if (cause === undefined) {
    const how = result.signal
      ? `Git was stopped by ${result.signal}`
      : `Git exited with code ${result.exitCode}`;
    return `Could not open ${path} (${how})`;
  }
  if (hasNotRepository(result.stderr)) {
    return `Not a git repository: ${path} (${cause})`;
  }
  const reason = cause.slice('fatal: '.length);
  // Only `cannot change to '<path>'` is known to quote `path` as given: elsewhere a short path
  // can appear by chance (`bad boolean config value 'core' for ...`).
  return reason.startsWith(`cannot change to '${path}': `) ? reason : `${reason} (opening ${path})`;
}

/**
 * Opening failed. The `-C` probe usually names the real cause (for example
 * `detected dubious ownership`), while the `--git-dir` probe only reports that `path` is not a
 * Git directory, so the message comes from the first probe (see {@link openFailureMessage}) and
 * `firstProbe` keeps its full result. The top-level result is the `--git-dir` probe's when it
 * ran and failed; otherwise (no retry, a repository refused for its owner, or a Git directory
 * that Git refuses from inside) it is the first probe's. `category` is `permission` when Git may
 * not enter `path` (`cannot change to '<path>': Permission denied`), else `unknown`.
 */
function notARepository(
  path: string,
  worktreeArgv: string[],
  worktreeResult: RawResult,
  bareResult: RawResult | undefined,
  label?: string,
  configArgv: readonly string[] = [],
): GitError {
  // Without a second probe, the top-level result is the first probe's.
  const last = bareResult ?? worktreeResult;
  return new GitError(
    'NonZeroExit',
    openFailureMessage(path, worktreeResult, label),
    {
      gitDir: path,
      exitCode: last.exitCode,
      ...(last.signal ? { signal: last.signal } : {}),
      stderr: last.stderr,
      firstProbe: {
        argv: [...configArgv, '-C', path, ...worktreeArgv],
        exitCode: worktreeResult.exitCode,
        ...(worktreeResult.signal ? { signal: worktreeResult.signal } : {}),
        stderr: worktreeResult.stderr,
      },
    },
    PERMISSION_DENIED_CHDIR_PATTERN.test(worktreeResult.stderr) ? 'permission' : 'unknown',
  );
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
  budget: ModuleWalkBudget = newModuleWalkBudget(),
): Promise<void> {
  const context: ExecutionContext = { type: 'worktree', workdir };
  // Each path is queried on its own, because a path may itself contain a newline.
  const topResult = await revParsePath(runner, context, ['--show-toplevel']);
  const gitDirResult = await revParsePath(runner, context, ['--absolute-git-dir']);
  const failed = [topResult, gitDirResult].find((result) => result.exitCode !== 0);
  if (failed !== undefined) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Could not list the submodules of untrusted repository ${label}`,
      { workdir, exitCode: failed.exitCode, stderr: failed.stderr },
    );
  }
  const top = topResult.path;
  const gitDir = gitDirResult.path;
  // A path that is not valid UTF-8 cannot be listed below, which would skip every submodule.
  refuseUndecodable(top, label, { workdir });
  if (expectedTop !== undefined && top !== expectedTop) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Refusing untrusted repository ${label}: its core.worktree points at ${top}`,
      { workdir },
    );
  }
  // The index is listed from the top-level directory without a pathspec, so that
  // `GIT_LITERAL_PATHSPECS` in the environment does not change what is listed.
  const index = await runner.run({ type: 'worktree', workdir: top }, [
    'ls-files',
    '--stage',
    '-z',
    '--full-name',
  ]);
  if (index.exitCode !== 0) {
    throw new GitError(
      'UnsafeRepoConfig',
      `Could not list the submodules of untrusted repository ${label}`,
      { workdir, exitCode: index.exitCode, stderr: index.stderr },
    );
  }
  for (const entry of index.stdout.split('\0')) {
    // `<mode> <object> <stage>\t<path>`; mode 160000 is a gitlink (submodule).
    const tab = entry.indexOf('\t');
    if (tab === -1 || !entry.startsWith('160000 ')) {
      continue;
    }
    const subpath = entry.slice(tab + 1);
    refuseUndecodable(subpath, label, { workdir });
    const subdir = `${top}/${subpath}`;
    // A submodule that is not checked out is a missing or empty directory.
    const subEntries = await listDirectory(fs, subdir);
    if (subEntries.length === 0) {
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
    // Without a repository of its own, Git finds the enclosing repository: not populated. A
    // directory with its own .git entry (or a link back to a directory with one) that names that
    // same Git directory is a worktree of its own, though, and Git would enter the submodules of
    // that index from there, again and again.
    if (subGitDir.path === gitDir) {
      // The file system may match `.GIT` to `.git`, as Git's own lookup does, so ask it too.
      if (
        subEntries.some((name) => name.toLowerCase() === '.git') ||
        (await fs.exists(`${subdir}/.git`))
      ) {
        throw new GitError(
          'UnsafeRepoConfig',
          `Refusing untrusted repository ${sublabel}: its .git entry is not a repository of its ` +
            'own, so Git finds the Git directory of the repository that contains it',
          { workdir: subdir },
        );
      }
      continue;
    }
    await assertDataOnlyRepoConfig(runner, fs, subContext, sublabel, true, 0, budget);
    await assertDataOnlySubmoduleConfigs(runner, fs, subdir, sublabel, subdir, budget);
  }
}

/** Literal pathspecs; Git refuses the other global pathspec settings together with it. */
const LITERAL_PATHSPEC_ENV: Readonly<Record<string, string>> = {
  GIT_LITERAL_PATHSPECS: '1',
  GIT_GLOB_PATHSPECS: '0',
  GIT_NOGLOB_PATHSPECS: '0',
  GIT_ICASE_PATHSPECS: '0',
};

/**
 * Convert GitOpenOptions to CliRunnerOptions.
 *
 * `credentialHelper` is the same setting as `credential.helper`; `ignoreSystemConfig` sets
 * `GIT_CONFIG_NOSYSTEM` and `literalPathspecs` sets {@link LITERAL_PATHSPEC_ENV}. The credential
 * fields are checked when the runner is created.
 */
function toCliRunnerOptions(
  fn: OpenFunctionName,
  opts: GitOpenOptions | undefined,
  untrusted: boolean,
): CliRunnerOptions {
  if (!opts) {
    return untrusted ? { configOverrides: untrustedRepoConfigOverrides() } : {};
  }
  if (opts.ignoreSystemConfig !== undefined && typeof opts.ignoreSystemConfig !== 'boolean') {
    throw new GitArgumentError(`${fn}: ignoreSystemConfig must be a boolean`);
  }
  if (opts.literalPathspecs !== undefined && typeof opts.literalPathspecs !== 'boolean') {
    throw new GitArgumentError(`${fn}: literalPathspecs must be a boolean`);
  }
  const credential = opts.credential;
  if (credential !== undefined && (typeof credential !== 'object' || credential === null)) {
    throw new GitArgumentError(`${fn}: credential must be an object`);
  }
  if (
    opts.credentialHelper !== undefined &&
    (typeof opts.credentialHelper !== 'string' || opts.credentialHelper.includes('\0'))
  ) {
    throw new GitArgumentError(`${fn}: credentialHelper must be a string without NUL`);
  }
  if (
    opts.credentialHelper !== undefined &&
    credential?.helper !== undefined &&
    opts.credentialHelper !== credential.helper
  ) {
    throw new GitArgumentError(
      `${fn}: credentialHelper and credential.helper name different helpers; set only one.`,
    );
  }
  const merged =
    opts.credentialHelper !== undefined && credential?.helper === undefined
      ? // A snapshot keeps a provider defined on a prototype (a class instance), bound to it.
        {
          ...(credential !== undefined ? snapshotCredential(credential) : {}),
          helper: opts.credentialHelper,
        }
      : credential;

  return {
    env: {
      ...opts.env,
      ...(opts.ignoreSystemConfig === true ? { GIT_CONFIG_NOSYSTEM: '1' } : {}),
      ...(opts.literalPathspecs === true ? LITERAL_PATHSPEC_ENV : {}),
    },
    inheritEnv: opts.inheritEnv,
    localizedMessages: opts.localizedMessages,
    pathPrefix: opts.pathPrefix,
    home: opts.home,
    // Replaces the credential configured on the context as a whole.
    ...(merged !== undefined ? { credential: merged } : {}),
    configOverrides: untrusted ? untrustedRepoConfigOverrides() : [],
  };
}

/** Git's refusal of a bare repository under `safe.bareRepository=explicit`. */
const BARE_REPOSITORY_REFUSAL = /^fatal: cannot use bare repository /m;

/**
 * What the message of a refusal under `safe.bareRepository=explicit` adds, by open function. Git
 * 2.38 to 2.44 refuse `<worktree>/.git` with the same line, so it says "if".
 */
const BARE_REFUSAL_HINT: Partial<Record<OpenFunctionName, string>> = {
  openRepo:
    '; if this is a bare repository, open it with openBareRepo (if it is the .git directory of a worktree, open the worktree directory)',
  openAnyRepo:
    '; if this is a bare repository, open it with openBareRepo, or with openAnyRepoEx, which asks Git again with safe.bareRepository=all (if it is the .git directory of a worktree, open the worktree directory)',
};

/**
 * Open an existing worktree repository
 *
 * This is the most common use case. Throws GitError if the repository is bare.
 *
 * @param path - Path to the repository working directory
 * @param opts - Environment isolation and credential options
 * @returns WorktreeRepo
 * Runs one Git process, `git -C <path> rev-parse --is-bare-repository --is-inside-git-dir
 * --show-cdup --git-dir`.
 *
 * @throws GitError with kind 'NotWorktreeRepo' if the repository is bare
 * @throws GitError with kind 'NonZeroExit' if `path` is a worktree's Git directory
 *   (`<worktree>/.git` or a directory inside it) without `core.worktree`: open the worktree
 *   directory
 * @throws GitError with kind 'NonZeroExit' if Git cannot open `path`. The message is
 *   `Not a git repository: <path> (<fatal: line>)` when Git says so (`isNotRepository()` is
 *   `true`); otherwise it is Git's reason without `fatal: `, followed by `(opening <path>)`
 *   except after `cannot change to '<path>'`: a path that does not exist, is not a directory or
 *   may not be entered (`cannot change to '<path>': ...`, `category` `permission` for
 *   `Permission denied`),
 *   a repository Git refuses for its owner (`detected dubious ownership`), an unsupported
 *   repository format, a broken configuration file or configuration value, or a refusal under
 *   `safe.bareRepository=explicit` (`cannot use bare repository`, which Git 2.38 to 2.44 also
 *   say for `<worktree>/.git`; the message names `openBareRepo` for a bare repository and the
 *   worktree directory for a `.git` directory)
 * @throws GitArgumentError if `opts.untrusted` or `opts.probeBare` is set: use
 *   `openUntrustedRepo` for an untrusted repository
 */
export async function openRepo(
  ctx: GitContext,
  path: string,
  opts?: GitOpenOptions,
): Promise<WorktreeRepo> {
  const repo = await openRepository('openRepo', ctx, path, opts, PLAIN_WORKTREE_OPEN);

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
 *
 * Throws GitError if the repository is not bare.
 *
 * @param path - Path to the bare repository (git-dir)
 * @param opts - Environment isolation and credential options
 * @returns BareRepo
 * Runs one Git process, `git -c safe.bareRepository=all -C <path> rev-parse --is-bare-repository
 * --is-inside-git-dir --show-cdup --git-dir`: Git discovers the repository from inside `path` and
 * applies its other checks, such as the owner's (`safe.directory`), so a bare repository opens also
 * under `safe.bareRepository=explicit`.
 *
 * @throws GitError with kind 'NotBareRepo' if the repository is not bare, also for a worktree's Git
 *   directory (`<worktree>/.git`), whose message says to open the worktree directory
 * @throws GitError with kind 'NonZeroExit' if Git cannot open `path`, with the message
 *   {@link openRepo} describes (`Not a git repository: <path> (...)` only when Git says so, else
 *   Git's reason, such as `detected dubious ownership` or `cannot change to '<path>': ...`)
 * @throws GitArgumentError if `opts.untrusted` or `opts.probeBare` is set: use
 *   `openUntrustedBareRepo` for an untrusted repository
 */
export async function openBareRepo(
  ctx: GitContext,
  path: string,
  opts?: GitOpenOptions,
): Promise<BareRepo> {
  const repo = await openRepository('openBareRepo', ctx, path, opts, PLAIN_BARE_OPEN);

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
 *
 * Returns either WorktreeRepo or BareRepo depending on the repository type.
 * Use this when you don't know the repository type at compile time.
 * Narrow the result with its `kind` field (`repo.kind === 'worktree'`).
 *
 * Runs one Git process, `git -C <path> rev-parse --is-bare-repository --is-inside-git-dir
 * --show-cdup --git-dir`. A worktree's Git directory is refused; a directory inside a bare
 * repository gives a handle naming the repository Git found. Under
 * `safe.bareRepository=explicit` Git refuses a bare repository that way, and this fails; open it
 * with {@link openBareRepo}, or with `openAnyRepoEx`, which asks Git again.
 *
 * @param path - Path to the repository (workdir or git-dir)
 * @param opts - Environment isolation and credential options
 * @returns WorktreeRepo or BareRepo depending on repository type
 * @throws GitError with kind 'NonZeroExit' on the same conditions and with the same message as
 *   {@link openRepo}, and for a bare repository refused under
 *   `safe.bareRepository=explicit`, whose message names `openBareRepo` and `openAnyRepoEx`
 * @throws GitArgumentError if `opts.untrusted` or `opts.probeBare` is set: use
 *   `openUntrustedAnyRepo` for an untrusted repository
 *
 * @example
 * ```typescript
 * const repo = await git.openAnyRepo(ctx, '/path/to/repo');
 * if (repo.kind === 'worktree') {
 *   const status = await git.status(repo);
 * } else {
 *   await git.fetch(repo, { remote: 'origin' });
 * }
 * ```
 */
export async function openAnyRepo(
  ctx: GitContext,
  path: string,
  opts?: GitOpenOptions,
): Promise<WorktreeRepo | BareRepo> {
  return await openRepository('openAnyRepo', ctx, path, opts, PLAIN_ANY_OPEN);
}

/** The public open functions, named in their argument errors. */
export type OpenFunctionName =
  | 'openRepo'
  | 'openBareRepo'
  | 'openAnyRepo'
  | 'openAnyRepoEx'
  | 'openUntrustedRepo'
  | 'openUntrustedBareRepo'
  | 'openUntrustedAnyRepo';

/**
 * How an open function opens `path`.
 *
 * - `untrusted`: the checks of the untrusted open functions (see `openUntrustedRepo`).
 * - `retryBare`: when Git refuses a bare repository under `safe.bareRepository=explicit`, ask
 *   again with `-c safe.bareRepository=all`, then open it with `--git-dir` (three processes).
 * - `bareProbe`: the one probe runs with `-c safe.bareRepository=all` (openBareRepo).
 */
export type OpenMode = {
  readonly untrusted: boolean;
  readonly retryBare: boolean;
  readonly bareProbe: boolean;
};
const PLAIN_WORKTREE_OPEN: OpenMode = { untrusted: false, retryBare: false, bareProbe: false };
const PLAIN_BARE_OPEN: OpenMode = { untrusted: false, retryBare: false, bareProbe: true };
const PLAIN_ANY_OPEN: OpenMode = PLAIN_WORKTREE_OPEN;

/**
 * Throw `GitError` kind `Aborted` when the open's signal is aborted: the filesystem steps of the
 * open are not signal-aware, so the signal is checked again before a result or another error.
 */
function throwIfAborted(signal: AbortSignal | undefined, path: string): void {
  if (signal?.aborted) {
    throw new GitError('Aborted', 'Opening the repository was aborted', { workdir: path });
  }
}

/** The open probe's answers: whether Git finds a worktree, and the Git directory it prints. */
interface OpenProbe {
  bare: boolean;
  insideGitDir: boolean;
  /** `--show-cdup`, printed only where Git finds a worktree. */
  cdup: string | undefined;
  /** `--git-dir`: `.` for `path` itself, otherwise the absolute directory Git found. */
  gitDir: string;
}

/**
 * Read the open probe (`--is-bare-repository --is-inside-git-dir --show-cdup --is-bare-repository
 * --git-dir`). `--show-cdup` prints a line only where Git finds a worktree, and it and `--git-dir`
 * may print a path holding line breaks, so the second `--is-bare-repository` marks where
 * `--show-cdup` ends: its first line is empty, `../` steps or an absolute path, never `true` or
 * `false`. Only the final line break is removed, since a path may end in spaces.
 */
function readOpenProbe(stdout: string): OpenProbe {
  // A POSIX path may hold a carriage return, so only Windows, where a path cannot, reads CRLF.
  const lines =
    process.platform === 'win32'
      ? stdout.replace(/\r?\n$/, '').split(/\r?\n/)
      : stdout.replace(/\n$/, '').split('\n');
  const [bareLine = '', insideLine] = lines;
  let marker = lines.indexOf(bareLine, 2);
  if (marker < 0) {
    marker = lines.length;
  }
  return {
    bare: bareLine === 'true',
    insideGitDir: insideLine === 'true',
    cdup: marker > 2 ? lines.slice(2, marker).join('\n') : undefined,
    gitDir: lines.slice(marker + 1).join('\n'),
  };
}

/**
 * The Git directory a bare repository's handle names: `path` when the probe's `--git-dir` is `.`,
 * that is when `path` is the Git directory itself; otherwise the directory Git found above `path`
 * (absolute, as Git prints it for a repository found from a directory inside it, with `\` on
 * Windows).
 */
function reportedGitDir(path: string, stdout: string): string {
  const probe = readOpenProbe(stdout);
  if (!probe.bare) {
    return path;
  }
  if (probe.gitDir === '.' || !/^(?:\/|[A-Za-z]:[\\/])/.test(probe.gitDir)) {
    return path;
  }
  // Git for Windows prints `C:/...`; the handle names it with the platform's separator, as the
  // path passed in does.
  return process.platform === 'win32' ? probe.gitDir.replaceAll('/', '\\') : probe.gitDir;
}

/**
 * Open `path` as `mode` says. Shared by the open functions here and the extended ones
 * (`openAnyRepoEx`, `openUntrustedRepo`, ...), which are the ones that may run more than one
 * Git process.
 */
export async function openRepository(
  fn: OpenFunctionName,
  ctx: GitContext,
  path: string,
  options: GitOpenOptions | undefined,
  mode: OpenMode,
): Promise<WorktreeRepo | BareRepo> {
  // Read the options once: the checks below run after awaits.
  const opts = snapshotOptions(options, GIT_OPEN_OPTION_KEYS);
  const runner = contextRunner(ctx);
  // The removed options are refused, never ignored: an open that silently skipped the untrusted
  // checks would let the repository's configuration run programs.
  if (opts?.untrusted !== undefined) {
    throw new GitArgumentError(
      `${fn}: the untrusted option was removed; open the repository with openUntrustedRepo, ` +
        'openUntrustedBareRepo or openUntrustedAnyRepo, which make the same checks',
    );
  }
  if (opts?.probeBare !== undefined) {
    throw new GitArgumentError(
      `${fn}: the probeBare option was removed; openRepo, openBareRepo and openAnyRepo run one ` +
        'Git process, and openAnyRepoEx asks Git again for a bare repository refused under ' +
        'safe.bareRepository=explicit. Delete probeBare: false, which is now how they behave; ' +
        'replace probeBare: true with openBareRepo, or openAnyRepoEx for the retry',
    );
  }
  const lfsMode = opts?.lfs === undefined ? undefined : checkedLfsMode(fn, opts.lfs);
  // Validates the options before any process starts.
  const runnerOptions =
    opts || mode.untrusted ? toCliRunnerOptions(fn, opts, mode.untrusted) : undefined;
  // Creating the runner checks the credential configuration, also before any process starts.
  const repoRunner = runnerOptions ? runner.withOptions(runnerOptions) : runner;
  // The open's own processes get the signal; the handle keeps repoRunner, without it.
  const probeRunner = repoRunner.withSignal(opts?.signal);
  try {
    if (mode.untrusted) {
      // Refused before any process starts.
      assertNoRepositoryEnv(probeRunner, path);
      // Asked of the runner the repository keeps, whose options (such as pathPrefix) may find another
      // Git than the context's.
      const versionResult = await probeRunner.runOrThrow({ type: 'global' }, ['--version']);
      const gitVersion = gitVersionFromOutput(versionResult.stdout);
      if (compareVersions(gitVersion, UNTRUSTED_REPO_MIN_GIT_VERSION) < 0) {
        throw new GitError(
          'UnsupportedGitVersion',
          `the untrusted open functions need Git ${UNTRUSTED_REPO_MIN_GIT_VERSION} or later (found ${gitVersion})`,
        );
      }
    }

    // Check if it's a bare repository
    const untrusted = mode.untrusted;
    // `--is-inside-git-dir` tells a worktree's Git directory (`<worktree>/.git`, or a directory
    // inside it), which is refused when `--show-cdup` prints no line, that is when Git finds no
    // worktree from there: the handle's commands would run outside the worktree. A Git directory
    // with `core.worktree` has one, and opens.
    // `--git-dir` prints `.` only when `path` is the Git directory itself: from a directory inside a
    // bare repository (`b.git/refs`), which `-C` also finds, it prints the repository, which the
    // handle then names, since the handle's commands run with `--git-dir`.
    const worktreeArgv = [
      'rev-parse',
      '--is-bare-repository',
      '--is-inside-git-dir',
      '--show-cdup',
      '--is-bare-repository',
      '--git-dir',
    ];
    const firstConfigArgv = mode.bareProbe ? ['-c', 'safe.bareRepository=all'] : [];
    let result: RawResult;
    try {
      // Read in English, so a refusal for ownership is recognized below.
      result = await probeRunner
        .withOptions({
          localizedMessages: false,
          ...(mode.bareProbe ? { configOverrides: ['safe.bareRepository=all'] } : {}),
        })
        .run({ type: 'worktree', workdir: path }, worktreeArgv);
    } catch (error) {
      if (error instanceof GitError && error.kind === 'Aborted') {
        throw error;
      }
      const diagnosed = await unopenablePath(error, path, ctx.runtime.fs);
      throwIfAborted(opts?.signal, path);
      throw diagnosed ?? error;
    }

    if (result.exitCode !== 0) {
      // Only a refusal under `safe.bareRepository=explicit`, where Git asks for an explicit
      // `--git-dir`, is opened that way. Any other refusal (a repository owned by another user, an
      // unreadable `.git` file, ...) stands, since `--git-dir` would skip the checks Git made.
      if (!BARE_REPOSITORY_REFUSAL.test(result.stderr)) {
        throw notARepository(path, worktreeArgv, result, undefined, undefined, firstConfigArgv);
      }
      if (!mode.retryBare) {
        const error = notARepository(
          path,
          worktreeArgv,
          result,
          undefined,
          undefined,
          firstConfigArgv,
        );
        // Named in the message, so a caller of openAnyRepo, which retried by default before 0.12,
        // finds the functions that open such a repository without another Git process here.
        error.message += BARE_REFUSAL_HINT[fn] ?? '';
        throw error;
      }
      // Git applies that rule before its other checks, such as the owner's, so `-C` is asked again
      // without it, and only its success lets the `--git-dir` probe run.
      const again = await probeRunner
        .withOptions({ localizedMessages: false, configOverrides: ['safe.bareRepository=all'] })
        .run({ type: 'worktree', workdir: path }, worktreeArgv);
      if (again.exitCode !== 0) {
        throw notARepository(path, worktreeArgv, again, undefined);
      }
      const gitDir = reportedGitDir(path, again.stdout);
      // Try as git-dir directly
      const bareResult = await probeRunner.run({ type: 'bare', gitDir }, [
        'rev-parse',
        '--is-bare-repository',
      ]);

      if (bareResult.exitCode !== 0) {
        throw notARepository(path, worktreeArgv, result, bareResult);
      }

      if (bareResult.stdout.trim() === 'true') {
        if (mode.untrusted) {
          await assertDataOnlyRepoConfig(
            probeRunner,
            ctx.runtime.fs,
            { type: 'bare', gitDir },
            path,
          );
        }
        throwIfAborted(opts?.signal, path);
        return createBareRepo(repoRunner, gitDir, lfsMode, opts?.literalPathspecs === true);
      }

      if (untrusted) {
        // `safe.bareRepository=explicit` stops `-C <worktree>/.git` on some Git versions.
        throw gitDirRefusal(path, result.exitCode, result.stderr);
      }
      // `path` is a non-bare Git directory (for example `<worktree>/.git`) that the `-C` probe
      // refused under `safe.bareRepository=explicit`, as some Git versions do.
      // Commands run with `-C <path>` would fail the same way, so do not return a repository.
      throw notARepository(path, worktreeArgv, result, undefined, 'Not an openable repository');
    }

    const probe = readOpenProbe(result.stdout);
    const isBare = probe.bare;
    const gitDir = isBare ? reportedGitDir(path, result.stdout) : path;
    // A Git directory with a worktree (`core.worktree`, as in `<super>/.git/modules/<name>`) makes
    // `--show-cdup` print a line before `--git-dir`. Newer Git (2.56; not 2.25) says such a
    // directory is inside the Git directory. Commands with `-C` there run in that worktree, so it
    // opens, except in untrusted mode, which refuses any Git directory.
    const hasWorktree = probe.cdup !== undefined;
    if (!isBare && probe.insideGitDir && (untrusted || !hasWorktree)) {
      if (mode.bareProbe && !untrusted) {
        // Not bare, as for the worktree itself, with the way to open it.
        throw new GitError(
          'NotBareRepo',
          `Expected bare repository but found the Git directory of a worktree: ${path}. ` +
            'Open a worktree by its top-level directory, not its .git directory',
          { workdir: path },
        );
      }
      throw gitDirRefusal(path, result.exitCode, result.stderr, untrusted);
    }

    if (untrusted) {
      // One allowance for the whole open, so each submodule does not start a new one.
      const budget = newModuleWalkBudget();
      await assertDataOnlyRepoConfig(
        probeRunner,
        ctx.runtime.fs,
        isBare ? { type: 'bare', gitDir } : { type: 'worktree', workdir: path },
        path,
        false,
        0,
        budget,
      );
      if (!isBare) {
        await assertDataOnlySubmoduleConfigs(
          probeRunner,
          ctx.runtime.fs,
          path,
          path,
          undefined,
          budget,
        );
      }
    }

    if (isBare) {
      // The handle names the Git directory: `path`, or the bare repository above it.
      throwIfAborted(opts?.signal, path);
      return createBareRepo(repoRunner, gitDir, lfsMode, opts?.literalPathspecs === true);
    }

    throwIfAborted(opts?.signal, path);
    return createWorktreeRepo(repoRunner, path, lfsMode, opts?.literalPathspecs === true);
  } catch (error) {
    // An abort while Git or a filesystem read was finishing can surface as that step's own error
    // (a refusal, a diagnosis); once the signal is aborted, the open reports the abort.
    if (!(error instanceof GitError && error.kind === 'Aborted')) {
      throwIfAborted(opts?.signal, path);
    }
    throw error;
  }
}
