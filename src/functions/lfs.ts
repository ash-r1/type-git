import type { GitContext } from '../core/context.js';
import {
  checkedLfsObjectIds,
  checkedLfsRemote,
  checkedOperand,
  checkedOperands,
  checkedRevision,
} from '../core/operands.js';
import { validateInput, validateOptions } from '../core/option-rules.js';
import type {
  LfsCheckoutOpts,
  LfsEnvInfo,
  LfsFetchOpts,
  LfsFileEntry,
  LfsLockEntry,
  LfsLockOpts,
  LfsLocksOpts,
  LfsLsFilesOpts,
  LfsMigrateExportOpts,
  LfsMigrateImportOpts,
  LfsMigrateInfoOpts,
  LfsPruneOpts,
  LfsPruneResult,
  LfsPullOpts,
  LfsPushObject,
  LfsPushOpts,
  LfsStatus,
  LfsStatusOpts,
  LfsTrackEntry,
  LfsTrackOpts,
  LfsUnlockOpts,
  RepoLfsInstallOpts,
  RepoLfsUninstallOpts,
  WorktreeRepo,
} from '../core/repo.js';
import type { ExecOpts, LfsMode } from '../core/types.js';
import { GitArgumentError, GitError } from '../core/types.js';
import { checkedCInt } from '../internal/c-int.js';
import { lfsLsFilesDebug } from '../internal/lfs-debug-listing.js';
import { lfsLocksFailure, splitTrace } from '../internal/lfs-locks-failure.js';
import {
  lfsRejectedJsonFlag,
  parseLfsFilesDebug,
  parseLfsFilesJson,
  parseLfsStatusJson,
  parseLfsTrackList,
  parseLfsTrackListJson,
  parseLfsVersion,
} from '../internal/lfs-output.js';
import {
  EXEC_OPTION_KEYS,
  optionKeys,
  refusedKeys,
  snapshotOptions,
} from '../internal/options-snapshot.js';
import { pathText } from '../internal/path-bytes.js';
import {
  checkedLfsMode,
  isGitContext,
  repoStateOf,
  withoutCallEnv,
} from '../internal/repo-state.js';
import { outputLines } from '../parsers/index.js';
import { lfsVersionInContext } from './git/lfs.js';
import { checkedPathList } from './shared.js';

const LFS_LS_FILES_OPTION_KEYS = [
  ...optionKeys<LfsLsFilesOpts>({
    long: true,
    size: true,
    all: true,
    deleted: true,
    include: true,
    exclude: true,
    json: true,
    ref: true,
  }),
  ...refusedKeys<LfsLsFilesOpts>('debug', 'nameOnly'),
  ...EXEC_OPTION_KEYS,
];

/**
 * Configure LFS mode for this repository
 */
export function setLfsMode(repo: WorktreeRepo, mode: LfsMode): void {
  const state = repoStateOf(repo, 'worktree');
  state.lfsMode = checkedLfsMode('setLfsMode', mode);
}

/** Go's `unicode.IsSpace` set, at the start or the end of a value. */
const LFS_OUTER_SPACE =
  /^[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g;

/**
 * Trim what Go's `strings.TrimSpace` trims, as Git LFS does to each pattern: its whitespace set
 * has U+0085 and lacks U+FEFF, unlike JavaScript's `trim()`.
 */
function lfsTrim(value: string): string {
  return value.replace(LFS_OUTER_SPACE, '');
}

/**
 * Whether a trimmed pattern names no path: an empty pattern, or one of `/` and `\` only. Git LFS
 * 3 strips one trailing separator and matches nothing with what is left; Git LFS 2 matches every
 * file with it (checked with 2.13.3 and 3.8.1: `,`, `/`, `//`, `/\`, `*.bin,`), so neither
 * applies it as written.
 */
function lfsEmptyPattern(pattern: string): boolean {
  return /^[/\\]*$/.test(pattern);
}

/**
 * Why a pattern that {@link lfsEmptyPattern} refuses names no path: blank, or separators only.
 */
function lfsEmptyPatternReason(pattern: string): string {
  return pattern === ''
    ? 'is empty'
    : 'is made only of "/" and "\\", which Git LFS 3 matches with no file and Git LFS 2 with every file';
}

/**
 * The comma-separated value of one Git LFS `--include` / `--exclude` filter.
 *
 * Git LFS reads a blank filter as "no filter" (for pull and fetch it also overrides
 * `lfs.fetchinclude` / `lfs.fetchexclude`), splits the value at commas and trims each pattern; an
 * empty pattern, or one made only of `/` and `\`, matches nothing in Git LFS 3 and every file in
 * Git LFS 2. A
 * blank list or string, a string with an empty comma-separated pattern, a blank list item, a list
 * item with a comma and a list item that starts or ends with whitespace are refused, so that the
 * filter Git LFS applies is the one the caller wrote. Whitespace is what Go's `strings.TrimSpace`
 * trims. Other strings are passed as written: their commas separate patterns. `lfsPull` takes a
 * list only.
 */
function lfsFilter(
  method: string,
  name: string,
  value: string | readonly string[],
  allowString = true,
): string {
  if (typeof value === 'string' && allowString) {
    if (value.includes('\0')) {
      throw new GitArgumentError(
        `${method}: ${name} must not contain a NUL character (got ${JSON.stringify(value)})`,
      );
    }
    if (lfsTrim(value) === '') {
      throw new GitArgumentError(
        `${method}: ${name} must not be empty; Git LFS reads an empty filter as no filter. Leave it out instead.`,
      );
    }
    const empty = value.split(',').map(lfsTrim).find(lfsEmptyPattern);
    if (empty !== undefined) {
      throw new GitArgumentError(
        `${method}: ${name} must name a path in each comma-separated pattern; a pattern ${lfsEmptyPatternReason(empty)} (got ${JSON.stringify(value)})`,
      );
    }
    return value;
  }
  if (!Array.isArray(value)) {
    throw new GitArgumentError(
      `${method}: ${name} must be ${allowString ? 'a string or ' : ''}an array of strings`,
    );
  }
  const patterns = checkedPathList(method, name, value as readonly string[]);
  if (patterns.length === 0) {
    throw new GitArgumentError(
      `${method}: ${name} must name at least one pattern; Git LFS reads an empty filter as no filter. Leave it out instead.`,
    );
  }
  for (const pattern of patterns) {
    if (lfsEmptyPattern(lfsTrim(pattern))) {
      throw new GitArgumentError(
        `${method}: an ${name} pattern must name a path; this one ${lfsEmptyPatternReason(lfsTrim(pattern))} (got ${JSON.stringify(pattern)})`,
      );
    }
    if (lfsTrim(pattern) !== pattern) {
      throw new GitArgumentError(
        `${method}: an ${name} pattern must not start or end with whitespace, which Git LFS trims (got ${JSON.stringify(pattern)})`,
      );
    }
    if (pattern.includes(',')) {
      throw new GitArgumentError(
        `${method}: an ${name} pattern must not contain a comma, which Git LFS reads as a separator (got ${JSON.stringify(pattern)}); pass each pattern as its own item`,
      );
    }
  }
  return patterns.join(',');
}

/**
 * Pull LFS objects
 *
 * Wraps: `git lfs pull`
 *
 * git-lfs replaces the pointer files in the work tree only when Git LFS is installed for the
 * repository (its filters configured, as `lfsInstall()` or `git lfs install` does). Otherwise
 * it downloads the objects, leaves the pointer files, writes "Skipping object checkout, Git LFS
 * is not installed for this repository." to stdout and exits 0, so the call resolves.
 */
export async function lfsPull(repo: WorktreeRepo, opts?: LfsPullOpts & ExecOpts): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('lfsPull', opts);

  const args = ['lfs', 'pull'];

  // An empty remote is refused rather than dropped, which would use the default remote.
  if (opts?.remote !== undefined) {
    args.push(checkedOperand('lfsPull', 'remote', checkedLfsRemote('lfsPull', opts.remote)));
  }

  if (opts?.include !== undefined) {
    args.push('--include', lfsFilter('lfsPull', 'include', opts.include, false));
  }

  if (opts?.exclude !== undefined) {
    args.push('--exclude', lfsFilter('lfsPull', 'exclude', opts.exclude, false));
  }

  if (state.lfsMode === 'disabled') {
    return;
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
    onLfsProgress: opts?.onLfsProgress,
    // git-lfs lists the files to check out with pathspec magic, which GIT_LITERAL_PATHSPECS
    // (`literalPathspecs: true`) turns off.
    env: { GIT_LITERAL_PATHSPECS: '0' },
  });
}

/**
 * `push <oid> => <path>`, matched against one line of output; the first word is Git LFS's own
 * (translatable) word for push. Git LFS prints the path as it is and ends the line with a line
 * feed alone, so the path runs to the end of the line, carriage returns, U+2028 and U+2029
 * included.
 */
const LFS_PUSH_DRY_RUN = /^\S+ ([0-9a-f]{64}) => (.*)$/s;

/**
 * Push LFS objects. With `dryRun`, return the objects Git LFS lists instead.
 *
 * Wraps: `git lfs push`
 *
 * @remarks
 * With `dryRun`, Git LFS lists each object the pushed commits reference once
 * (`push <oid> => <path>`) without asking the server which ones it already has, so the list can
 * hold objects a real push would skip. Without `dryRun`, Git LFS lists nothing and the result is
 * `undefined`; where the repository handle has LFS disabled, nothing runs and it is `undefined`
 * too.
 */
export async function lfsPush(
  repo: WorktreeRepo,
  opts?: LfsPushOpts & ExecOpts,
): Promise<LfsPushObject[] | undefined> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('lfsPush', opts);
  const dryRun = opts?.dryRun === true;

  if (opts?.stdin && opts.objectId === undefined && !opts.ref) {
    throw new TypeError('lfsPush with stdin requires objectId or ref');
  }

  const args = ['lfs', 'push'];

  if (dryRun) {
    args.push('--dry-run');
  }

  const oids =
    opts?.objectId !== undefined
      ? checkedLfsObjectIds(
          'lfsPush',
          'objectId',
          Array.isArray(opts.objectId) ? opts.objectId : [opts.objectId],
        )
      : undefined;
  if (oids?.length === 0 && !opts?.stdin) {
    throw new TypeError('lfsPush with objectId requires at least one OID unless stdin is enabled');
  }
  if (oids) {
    args.push('--object-id');
  } else if (opts?.all) {
    args.push('--all');
  }
  args.push(checkedOperand('lfsPush', 'remote', opts?.remote ?? 'origin'));

  const values = oids ?? (opts?.ref ? [opts.ref] : []);
  if (opts?.stdin && oids === undefined && values.length > 0) {
    // git-lfs resolves each stdin line with git rev-parse, which reads --all as an option,
    // and a line feed inside the ref would start another line. The check reads the same value
    // that is written to stdin.
    const ref = checkedOperand('lfsPush', 'ref', values[0] as string);
    if (ref.includes('\n')) {
      throw new GitArgumentError(
        `lfsPush: ref must not contain a line feed with stdin (got ${JSON.stringify(ref)}).`,
      );
    }
  }
  if (opts?.stdin) {
    args.push('--stdin');
  } else {
    args.push(...checkedOperands('lfsPush', 'ref', values));
  }

  if (state.lfsMode === 'disabled') {
    return undefined;
  }

  // With dryRun stdout holds paths, read as bytes so that a name that is not valid UTF-8 keeps
  // them (see `runNamesOrThrow`).
  const run = dryRun ? runner.runNamesOrThrow.bind(runner) : runner.runOrThrow.bind(runner);
  const result = await run(context, args, {
    stdin: opts?.stdin ? (values.length > 0 ? `${values.join('\n')}\n` : '') : undefined,
    // `git lfs push --stdin` reads every line: an unread OID list must not pass as success.
    failOnStdinError: opts?.stdin === true,
    signal: opts?.signal,
    onProgress: opts?.onProgress,
    onLfsProgress: opts?.onLfsProgress,
  });
  if (!dryRun) {
    return undefined;
  }
  return result.stdout.split('\n').flatMap((line) => {
    const match = LFS_PUSH_DRY_RUN.exec(line);
    return match ? [{ oid: match[1] ?? '', path: pathText(match[2] ?? '') }] : [];
  });
}

/**
 * Get LFS status
 *
 * Wraps: `git lfs status`
 */
export async function lfsStatus(
  repo: WorktreeRepo,
  opts?: LfsStatusOpts & ExecOpts,
): Promise<LfsStatus> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('lfsStatus', opts);
  const result = await runner.runOrThrow(
    context,
    // Git LFS keys the files by Git's quoted names; quotePath keeps a name that is not valid UTF-8
    // quoted, so its bytes survive the JSON, whatever core.quotePath says.
    ['-c', 'core.quotePath=true', 'lfs', 'status', '--json'],
    withoutCallEnv(opts),
  );
  return parseLfsStatusJson(result.stdout);
}

/** The --when-unverified values git-lfs accepts, by option value (panic and ignore are aliases). */
const WHEN_UNVERIFIED: ReadonlyMap<string, 'halt' | 'continue'> = new Map([
  ['halt', 'halt'],
  ['continue', 'continue'],
  ['panic', 'halt'],
  ['ignore', 'continue'],
]);

/** `N local objects, M retained[, K verified with remote][, J not on remote], done.` (2.x: `prune: ... object(s)`) */
const PRUNE_SUMMARY =
  /^(?:prune: )?(\d+) local objects?(?:\(s\))?, (\d+) retained(?:, (\d+) verified with remote)?(?:, (\d+) not on remote)?, done\.$/m;
/** `N files would be pruned (SIZE), done.` (2.x: `prune: N file(s) ...`) */
const PRUNE_DRY_RUN = /^(?:prune: )?(\d+) files?(?:\(s\))? would be pruned \(([^)]*)\), done\.$/m;
/** The deletion progress, whose last total is the number deleted. */
const PRUNE_DELETED = /Deleting objects: +\d+% \(\d+\/(\d+)\)/g;

/**
 * Read the summary `git lfs prune` prints on stdout. A count Git LFS did not print is `undefined`,
 * not guessed: with `--dry-run --verbose` the object list overwrites the `would be pruned` line.
 * Git LFS prints nothing after the summary only when nothing is prunable, which reads as 0, and
 * nothing at all only when there is no local object.
 */
function parseLfsPrune(stdout: string, dryRun: boolean): LfsPruneResult {
  const text = stdout.replace(/\r/g, '\n');
  if (text.trim() === '') {
    // Git LFS prints the summary once it counts a local object, so a run that printed nothing
    // found none (pruneTaskDisplayProgress in command_prune.go).
    return { localObjects: 0, retained: 0, pruned: 0 };
  }
  const summary = PRUNE_SUMMARY.exec(text);
  const result: LfsPruneResult = {
    localObjects: undefined,
    retained: undefined,
    pruned: undefined,
  };
  if (summary) {
    const [, local, retained, verified, missing] = summary;
    result.localObjects = Number(local);
    result.retained = Number(retained);
    if (verified !== undefined) {
      result.verifiedWithRemote = Number(verified);
    }
    if (missing !== undefined) {
      result.notOnRemote = Number(missing);
    }
    if (text.slice(summary.index + summary[0].length).trim() === '') {
      result.pruned = 0;
    }
  }
  if (dryRun) {
    const wouldPrune = PRUNE_DRY_RUN.exec(text);
    if (wouldPrune) {
      result.pruned = Number(wouldPrune[1]);
      result.prunedSize = wouldPrune[2] ?? '';
    }
  } else {
    const deleted = [...text.matchAll(PRUNE_DELETED)].at(-1);
    if (deleted) {
      result.pruned = Number(deleted[1]);
    }
  }
  return result;
}

/**
 * Prune old and unreferenced LFS objects from local storage, and return what Git LFS counted.
 *
 * Wraps: `git lfs prune`
 *
 * @remarks
 * See {@link LfsPruneOpts} for what a prune keeps. To check before deleting, call it with
 * `dryRun` first:
 *
 * ```ts
 * const plan = await lfsPrune(repo, { dryRun: true, verifyRemote: true });
 * if (plan.pruned !== 0) await lfsPrune(repo, { verifyRemote: true });
 * ```
 *
 * With `verifyRemote`, a reachable object the remote lacks makes Git LFS stop without deleting
 * anything (a `GitError` with exit code 2 whose stderr lists the objects) unless
 * `whenUnverified` is `continue`. An unreachable one (an object only a deleted branch held) is
 * deleted whatever the remote holds unless `verifyUnreachable` or
 * `lfs.pruneverifyunreachablealways` (Git LFS 3.5.0+) turns the check on for it too. `force` and `recent`
 * need Git LFS 3.0.0, and `verifyUnreachable`,
 * `noVerifyUnreachable` and `whenUnverified` need Git LFS 3.5.0; older releases refuse them as
 * unknown flags. A count Git LFS does not print is `undefined` (with `dryRun` and `verbose`,
 * `pruned` and `prunedSize`; all of them when other output replaces the summary). A run that
 * prints nothing found no local object, and counts 0 throughout. Where the repository handle
 * has LFS disabled, nothing runs: `pruned` is 0 and the other counts are `undefined`.
 */
export async function lfsPrune(
  repo: WorktreeRepo,
  opts?: LfsPruneOpts & ExecOpts,
): Promise<LfsPruneResult> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('lfsPrune', opts);
  const dryRun = opts?.dryRun === true;

  const args = ['lfs', 'prune'];

  if (opts?.force) {
    args.push('--force');
  }

  if (dryRun) {
    args.push('--dry-run');
  }

  if (opts?.verifyRemote) {
    args.push('--verify-remote');
  }

  if (opts?.noVerifyRemote) {
    args.push('--no-verify-remote');
  }

  // Git LFS names the flag --verify-unreachable; verifyUnreferenced is its deprecated alias.
  if (opts?.verifyUnreachable || opts?.verifyUnreferenced) {
    args.push('--verify-unreachable');
  }

  if (opts?.noVerifyUnreachable) {
    args.push('--no-verify-unreachable');
  }

  if (opts?.recent) {
    args.push('--recent');
  }

  if (opts?.verbose) {
    args.push('--verbose');
  }

  if (opts?.whenUnverified !== undefined) {
    // Git LFS accepts only halt and continue; panic and ignore are deprecated aliases.
    const mode = WHEN_UNVERIFIED.get(opts.whenUnverified);
    if (mode === undefined) {
      throw new GitArgumentError(
        `lfsPrune: whenUnverified must be 'halt' or 'continue' (got ${JSON.stringify(opts.whenUnverified)}).`,
      );
    }
    args.push(`--when-unverified=${mode}`);
  }

  if (state.lfsMode === 'disabled') {
    return { localObjects: undefined, retained: undefined, pruned: 0 };
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
  });
  return parseLfsPrune(result.stdout, dryRun);
}

/**
 * Fetch LFS objects from remote
 *
 * Wraps: `git lfs fetch`
 */
export async function lfsFetch(repo: WorktreeRepo, opts?: LfsFetchOpts & ExecOpts): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('lfsFetch', opts);

  const args = ['lfs', 'fetch'];

  if (opts?.dryRun) {
    args.push('--dry-run');
  }
  if (opts?.refetch) {
    args.push('--refetch');
  }
  if (opts?.json) {
    args.push('--json');
  }

  if (opts?.all) {
    args.push('--all');
  }

  if (opts?.prune) {
    args.push('--prune');
  }

  if (opts?.recent) {
    args.push('--recent');
  }

  if (opts?.include !== undefined) {
    args.push('--include', lfsFilter('lfsFetch', 'include', opts.include));
  }

  if (opts?.exclude !== undefined) {
    args.push('--exclude', lfsFilter('lfsFetch', 'exclude', opts.exclude));
  }

  if (opts?.remote !== undefined) {
    checkedLfsRemote('lfsFetch', opts.remote);
  }
  if (opts?.remote !== undefined || opts?.refs) {
    args.push(checkedOperand('lfsFetch', 'remote', opts?.remote ?? 'origin'));
  }

  if (opts?.refs) {
    const refList = Array.isArray(opts.refs) ? opts.refs : [opts.refs];
    args.push(...checkedOperands('lfsFetch', 'refs', refList));
  }

  if (state.lfsMode === 'disabled') {
    return;
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
    onLfsProgress: opts?.onLfsProgress,
  });
}

/**
 * Install Git LFS hooks for this repository
 *
 * Wraps: `git lfs install --local`
 *
 * Installs LFS hooks to the repository's .git/config file.
 * This ensures LFS configuration is scoped to this repository only.
 *
 * @remarks
 * Internally always adds `--local` flag (or `--worktree` if specified).
 * For global or system-wide installation, use `globalLfsInstall(ctx)` from `type-git/lfs` instead.
 *
 * @example
 * ```typescript
 * // Install LFS locally for this repository
 * await lfs.lfsInstall(repo);
 *
 * // Install for worktree only (Git 2.20.0+)
 * await lfs.lfsInstall(repo, { worktree: true });
 * ```
 */
export async function lfsInstall(
  repo: WorktreeRepo,
  opts?: RepoLfsInstallOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['lfs', 'install'];

  if (opts?.force) {
    args.push('--force');
  }

  // Use --worktree if specified, otherwise default to --local
  if (opts?.worktree) {
    args.push('--worktree');
  } else {
    args.push('--local');
  }

  if (opts?.skipSmudge) {
    args.push('--skip-smudge');
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Uninstall Git LFS hooks from this repository
 *
 * Wraps: `git lfs uninstall --local`
 *
 * Removes LFS hooks from the repository's .git/config file.
 *
 * @remarks
 * Internally always adds `--local` flag (or `--worktree` if specified).
 * For global or system-wide uninstallation, use `globalLfsUninstall(ctx)` from `type-git/lfs` instead.
 *
 * @example
 * ```typescript
 * // Uninstall LFS from this repository
 * await lfs.lfsUninstall(repo);
 * ```
 */
export async function lfsUninstall(
  repo: WorktreeRepo,
  opts?: RepoLfsUninstallOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['lfs', 'uninstall'];

  // Use --worktree if specified, otherwise default to --local
  if (opts?.worktree) {
    args.push('--worktree');
  } else {
    args.push('--local');
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * List LFS files in the repository
 *
 * Wraps: `git lfs ls-files`
 *
 * Git LFS writes the listing as JSON, which holds text only: a byte of a file name that is not
 * valid UTF-8 arrives as U+FFFD, so such a `path` does not name the file. List the files with
 * `lsFiles()` when names may not be UTF-8.
 */
export async function lfsLsFiles(
  repo: WorktreeRepo,
  options?: LfsLsFilesOpts & ExecOpts,
): Promise<LfsFileEntry[]> {
  // Validate and build from one snapshot: see snapshotOptions.
  const opts = snapshotOptions(options, LFS_LS_FILES_OPTION_KEYS);
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('lfsLsFiles', opts);

  const args = ['lfs', 'ls-files', '--json'];

  if (opts?.long) {
    args.push('--long');
  }

  // biome-ignore lint/style/useExplicitLengthCheck: size is a boolean option, not a length property
  if (opts?.size) {
    args.push('--size');
  }

  // The selection options and the reference follow the text-only flags (--long, --size).
  const textOnly = args.length;

  if (opts?.all) {
    args.push('--all');
  }

  if (opts?.deleted) {
    args.push('--deleted');
  }

  if (opts?.include !== undefined) {
    args.push('--include', lfsFilter('lfsLsFiles', 'include', opts.include));
  }

  if (opts?.exclude !== undefined) {
    args.push('--exclude', lfsFilter('lfsLsFiles', 'exclude', opts.exclude));
  }

  if (opts?.ref !== undefined) {
    // git-lfs hands the reference to git rev-list --stdin as a line (with deleted), where a
    // line feed would start another line such as --branches.
    if (opts.ref.includes('\n')) {
      throw new GitArgumentError('lfsLsFiles: ref must not contain a line feed.');
    }
    args.push(checkedRevision('lfsLsFiles', 'ref', opts.ref));
  }

  if (state.lfsMode === 'disabled') {
    return [];
  }

  // `--json` arrived in Git LFS 3.2; older releases refuse it as an unknown flag, and their
  // `--debug` listing carries the same fields. `--long` and `--size` only shape the text listing.
  const json = await runner.run(context, args, { signal: opts?.signal });
  if (lfsRejectedJsonFlag(json)) {
    const stdout = await lfsLsFilesDebug(
      runner,
      context,
      ['--debug', ...args.slice(textOnly)],
      {
        ...(opts?.ref !== undefined ? { ref: opts.ref } : {}),
        all: opts?.all === true,
        deleted: opts?.deleted === true,
      },
      opts?.signal,
    );
    return parseLfsFilesDebug(stdout);
  }
  runner.checkResult(context, args, json);
  return parseLfsFilesJson(json.stdout);
}

/**
 * Track files with LFS
 *
 * Wraps: `git lfs track <pattern>...`
 */
export async function lfsTrack(
  repo: WorktreeRepo,
  patterns: string | string[],
  opts?: LfsTrackOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['lfs', 'track'];

  if (opts?.verbose) {
    args.push('--verbose');
  }

  if (opts?.dryRun) {
    args.push('--dry-run');
  }

  if (opts?.lockable) {
    args.push('--lockable');
  }

  if (opts?.noModifyAttrs) {
    args.push('--no-modify-attrs');
  }

  if (opts?.noExcluded) {
    args.push('--no-excluded');
  }

  const patternList = Array.isArray(patterns) ? patterns : [patterns];
  args.push(...checkedOperands('lfsTrack', 'patterns', patternList));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * List tracked patterns
 *
 * Wraps: `git lfs track` (without arguments)
 */
export async function lfsTrackList(repo: WorktreeRepo, opts?: ExecOpts): Promise<LfsTrackEntry[]> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  if (state.lfsMode === 'disabled') {
    return [];
  }

  // `--json` (Git LFS 3.2+) keeps the pattern and the lockable flag apart; older releases
  // reject the flag as unknown, so only then fall back to the text listing. Any other failure
  // is the listing's own and is thrown as it is, without a second run.
  const args = ['lfs', 'track', '--json'];
  const json = await runner.run(context, args, { signal: opts?.signal });
  if (lfsRejectedJsonFlag(json)) {
    const result = await runner.runOrThrow(context, ['lfs', 'track'], {
      signal: opts?.signal,
    });
    return parseLfsTrackList(result.stdout);
  }
  runner.checkResult(context, args, json);
  return parseLfsTrackListJson(json.stdout);
}

/**
 * Untrack files from LFS
 *
 * Wraps: `git lfs untrack <pattern>...`
 */
export async function lfsUntrack(
  repo: WorktreeRepo,
  patterns: string | string[],
  opts?: ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['lfs', 'untrack'];

  const patternList = Array.isArray(patterns) ? patterns : [patterns];
  args.push(...checkedOperands('lfsUntrack', 'patterns', patternList));

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Lock a file
 *
 * Wraps: `git lfs lock <path>`
 *
 * Runs with any {@link LfsMode}, `'disabled'` included: locks live on the LFS server and do not
 * depend on LFS objects or the smudge filter.
 */
export async function lfsLock(
  repo: WorktreeRepo,
  path: string,
  opts?: LfsLockOpts & ExecOpts,
): Promise<LfsLockEntry> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);

  const args = ['lfs', 'lock', '--json'];

  if (opts?.remote !== undefined) {
    args.push(`--remote=${checkedLfsRemote('lfsLock', opts.remote)}`);
  }

  args.push(checkedOperand('lfsLock', 'path', path));

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  type LockJson = {
    id: string;
    path: string;
    owner?: { name: string } | null;
    // biome-ignore lint/style/useNamingConvention: locked_at is from git-lfs JSON output
    locked_at: string;
  };
  // git-lfs 3 prints an array with one entry per path it locked; older releases printed the
  // lock itself.
  const parsed = JSON.parse(result.stdout) as LockJson | LockJson[];
  const data = Array.isArray(parsed) ? parsed[0] : parsed;
  if (data === undefined) {
    throw new GitError(
      'ParseError',
      `lfsLock: git-lfs reported no lock for ${JSON.stringify(path)}`,
      {
        argv: args,
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
      },
    );
  }

  return {
    id: data.id,
    path: data.path,
    owner: { name: data.owner?.name ?? '' },
    lockedAt: new Date(data.locked_at),
  };
}

/**
 * Unlock a file
 *
 * Wraps: `git lfs unlock <path>`
 *
 * Runs with any {@link LfsMode}, `'disabled'` included (see {@link lfsLock}).
 */
export async function lfsUnlock(
  repo: WorktreeRepo,
  pathOrId: string,
  opts?: LfsUnlockOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);

  const args = ['lfs', 'unlock'];

  if (opts?.force) {
    args.push('--force');
  }

  if (opts?.remote !== undefined) {
    args.push(`--remote=${checkedLfsRemote('lfsUnlock', opts.remote)}`);
  }

  // Read the ID once: the branch, the match check and the argv must all see the same value.
  const id = opts?.id;
  if (id) {
    // --id takes the lock ID as its own value, and git-lfs refuses an ID together with paths,
    // so the ID travels attached to the flag and no path operand follows.
    if (pathOrId !== '' && pathOrId !== id) {
      throw new GitArgumentError(
        `lfsUnlock: pathOrId ${JSON.stringify(pathOrId)} differs from id ` +
          `${JSON.stringify(id)}; git-lfs unlocks either one ID or a set of paths.`,
      );
    }
    args.push(`--id=${id}`);
  } else {
    args.push(checkedOperand('lfsUnlock', 'pathOrId', pathOrId));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * List locked files
 *
 * Wraps: `git lfs locks`
 *
 * Runs with any {@link LfsMode}, `'disabled'` included (see {@link lfsLock}).
 *
 * Git LFS answers `git lfs locks --json` with an empty list and exit code 0 whenever its request
 * to the lock server fails. Unless `local` or `cached` is set, the command therefore runs with
 * `GIT_TRACE=1` (in place of any `GIT_TRACE` of the context or `env`), and throws a `GitError`
 * (kind `NonZeroExit` with exit code 0) when the last answer was HTTP 400 or more or the last
 * request got none, or, with no request shown, git-lfs printed a `fatal:` or `error:` line. Its category is
 * `auth` for 401, 403 and 407, `lfs` for 404 (not retryable), 429 and 5xx, and `network` for no
 * answer, which a TLS failure also is here. When no request shows (no remote, a `file://` or
 * SSH-only remote) and nothing failed, `[]` still does not prove that no file is locked. A later
 * page of a long listing is checked only after a page body that git-lfs traced on one line (not
 * after pretty-printed JSON).
 */
export async function lfsLocks(
  repo: WorktreeRepo,
  opts?: LfsLocksOpts & ExecOpts,
): Promise<LfsLockEntry[]> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);

  // Read each option once so the rules and the argv see the same values (getters included), and
  // the rules see the --json this method always sends.
  const remote = opts?.remote;
  const path = opts?.path;
  const id = opts?.id;
  const local = opts?.local;
  const cached = opts?.cached;
  const verify = opts?.verify;
  const limit = opts?.limit;
  // Only these values reach the rules, so no getter runs a second time.
  validateOptions('lfsLocks', {
    remote,
    path,
    id,
    local,
    cached,
    verify,
    limit,
    json: true,
  });
  const args = ['lfs', 'locks', '--json'];
  if (verify) {
    args.push('--verify');
  }

  if (remote !== undefined) {
    args.push(`--remote=${checkedLfsRemote('lfsLocks', remote)}`);
  }

  if (path) {
    args.push(`--path=${path}`);
  }

  if (id) {
    args.push(`--id=${id}`);
  }

  if (local) {
    args.push('--local');
  }

  if (cached) {
    args.push('--cached');
  }

  if (limit !== undefined) {
    args.push('--limit', String(limit));
  }

  // git-lfs exits 0 with `[]` when its request to the lock server fails: its trace tells (see
  // internal/lfs-locks-failure.ts). `--local` and `--cached` ask no server.
  const asksServer = !(local || cached);
  const traced = await runner.run(context, args, {
    signal: opts?.signal,
    ...(asksServer ? { env: { GIT_TRACE: '1' } } : {}),
  });
  const { trace, rest } = asksServer
    ? splitTrace(traced.stderr)
    : { trace: [], rest: traced.stderr };
  const result = { ...traced, stderr: rest };
  runner.checkResult(context, args, result);
  const failure = asksServer ? lfsLocksFailure(trace, rest) : undefined;
  if (failure) {
    throw new GitError(
      'NonZeroExit',
      `git lfs locks reported no error, but ${failure.reason}`,
      {
        argv: ['git', ...args],
        exitCode: result.exitCode,
        stdout: result.stdout,
        // the requests and answers only: a traced body chunk such as `404` would read as one
        stderr: [...failure.exchange, rest].join('\n').trim(),
      },
      failure.category,
    );
  }

  type Lock = {
    id: string;
    path: string;
    owner?: { name: string };
    // biome-ignore lint/style/useNamingConvention: Git LFS JSON field
    locked_at: string;
  };
  const data = JSON.parse(result.stdout) as
    | Lock[]
    | { ours: Lock[] | null; theirs: Lock[] | null }
    | null;
  const convert = (lock: Lock, ours?: boolean): LfsLockEntry => ({
    id: lock.id,
    path: lock.path,
    owner: { name: lock.owner?.name ?? '' },
    lockedAt: new Date(lock.locked_at),
    ...(ours === undefined ? {} : { ours }),
  });
  if (!data) {
    return [];
  }
  return Array.isArray(data)
    ? data.map((lock) => convert(lock))
    : [
        ...(data.ours ?? []).map((lock) => convert(lock, true)),
        ...(data.theirs ?? []).map((lock) => convert(lock, false)),
      ];
}

/**
 * Checkout LFS files (replace pointer files with actual content)
 *
 * Wraps: `git lfs checkout`
 *
 * When Git LFS is not installed for the repository (see {@link lfsPull}), git-lfs leaves the
 * pointer files, writes "Cannot checkout LFS objects, Git LFS is not installed." to stdout and
 * exits 0, so the call resolves.
 */
export function lfsCheckout(
  repo: WorktreeRepo,
  patterns: string | [string],
  opts: LfsCheckoutOpts & { to: string } & ExecOpts,
): Promise<void>;

export function lfsCheckout(
  repo: WorktreeRepo,
  patterns?: string | string[],
  opts?: LfsCheckoutOpts & { to?: '' | undefined } & ExecOpts,
): Promise<void>;

export async function lfsCheckout(
  repo: WorktreeRepo,
  patterns?: string | string[],
  opts?: LfsCheckoutOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  // Options are refused the same way whether or not Git LFS is enabled.
  validateOptions('lfsCheckout', opts);
  validateInput('lfsCheckout', { ...opts, patterns });

  const args = ['lfs', 'checkout'];
  for (const stage of ['base', 'ours', 'theirs'] as const) {
    if (opts?.[stage]) {
      args.push(`--${stage}`);
    }
  }
  if (opts?.to !== undefined) {
    args.push('--to', opts.to);
  }

  if (patterns) {
    const patternList = Array.isArray(patterns) ? patterns : [patterns];
    args.push(...checkedOperands('lfsCheckout', 'patterns', patternList));
  }

  if (state.lfsMode === 'disabled') {
    return;
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
    onLfsProgress: opts?.onLfsProgress,
    // git-lfs lists the files to check out with pathspec magic, which GIT_LITERAL_PATHSPECS
    // (`literalPathspecs: true`) turns off.
    env: { GIT_LITERAL_PATHSPECS: '0' },
  });
}

/**
 * Show information about LFS files that would be migrated
 *
 * Wraps: `git lfs migrate info`
 */
export async function lfsMigrateInfo(
  repo: WorktreeRepo,
  opts?: LfsMigrateInfoOpts & ExecOpts,
): Promise<string> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('lfsMigrateInfo', opts);
  const args = ['lfs', 'migrate', 'info'];
  appendMigrateArgs('lfsMigrateInfo', args, opts);
  if (typeof opts?.top === 'number') {
    checkedCInt('lfsMigrateInfo', 'top', opts.top);
  }
  for (const key of ['above', 'top', 'unit', 'pointers'] as const) {
    if (opts?.[key] !== undefined) {
      args.push(`--${key}=${opts[key]}`);
    }
  }
  if (opts?.fixup) {
    args.push('--fixup');
  }
  if (opts?.refs !== undefined) {
    args.push('--', ...(Array.isArray(opts.refs) ? opts.refs : [opts.refs]));
  }
  if (state.lfsMode === 'disabled') {
    return '';
  }

  const result = await runner.runOrThrow(context, args, { signal: opts?.signal });
  return result.stdout;
}

/**
 * Import files into LFS
 *
 * Wraps: `git lfs migrate import`
 */
export async function lfsMigrateImport(
  repo: WorktreeRepo,
  opts?: LfsMigrateImportOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('lfsMigrateImport', opts);
  const args = ['lfs', 'migrate', 'import'];
  appendMigrateArgs('lfsMigrateImport', args, opts);
  if (opts?.above !== undefined) {
    args.push(`--above=${opts.above}`);
  }
  if (opts?.fixup) {
    args.push('--fixup');
  }
  if (opts?.noRewrite) {
    args.push('--no-rewrite');
  }
  if (opts?.verbose) {
    args.push('--verbose');
  }
  if (opts?.objectMap !== undefined) {
    args.push(`--object-map=${opts.objectMap}`);
  }
  if (opts?.message !== undefined) {
    args.push(`--message=${opts.message}`);
  }
  const operands = opts?.noRewrite ? opts.files : opts?.refs;
  if (operands !== undefined) {
    args.push('--', ...(Array.isArray(operands) ? operands : [operands]));
  }
  if (state.lfsMode === 'disabled') {
    return;
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
    onProgress: opts?.onProgress,
  });
}

/**
 * Export files from LFS
 *
 * Wraps: `git lfs migrate export`
 */
export async function lfsMigrateExport(
  repo: WorktreeRepo,
  opts: LfsMigrateExportOpts & ExecOpts,
): Promise<void> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  validateOptions('lfsMigrateExport', opts);
  const args = ['lfs', 'migrate', 'export'];
  appendMigrateArgs('lfsMigrateExport', args, opts);
  if (opts.remote !== undefined) {
    args.push(`--remote=${opts.remote}`);
  }
  if (opts.verbose) {
    args.push('--verbose');
  }
  if (opts.objectMap !== undefined) {
    args.push(`--object-map=${opts.objectMap}`);
  }
  if (opts.refs !== undefined) {
    args.push('--', ...(Array.isArray(opts.refs) ? opts.refs : [opts.refs]));
  }
  if (state.lfsMode === 'disabled') {
    return;
  }

  await runner.runOrThrow(context, args, {
    signal: opts.signal,
    onProgress: opts.onProgress,
  });
}

function appendMigrateArgs(
  method: string,
  args: string[],
  opts?: Pick<
    LfsMigrateInfoOpts,
    'everything' | 'include' | 'exclude' | 'includeRef' | 'excludeRef' | 'skipFetch' | 'yesReally'
  >,
): void {
  if (opts?.everything) {
    args.push('--everything');
  }
  for (const key of ['include', 'exclude'] as const) {
    const value = opts?.[key];
    // Cobra StringVar replaces preceding values. Emit one comma-separated filter.
    if (value !== undefined) {
      args.push(`--${key}=${lfsFilter(method, key, value)}`);
    }
  }
  for (const [key, flag] of [
    ['includeRef', '--include-ref'],
    ['excludeRef', '--exclude-ref'],
  ] as const) {
    const value = opts?.[key];
    if (value !== undefined) {
      for (const ref of Array.isArray(value) ? value : [value]) {
        args.push(`${flag}=${ref}`);
      }
    }
  }
  if (opts?.skipFetch) {
    args.push('--skip-fetch');
  }
  if (opts?.yesReally) {
    args.push('--yes');
  }
}

/**
 * Get LFS environment information
 *
 * Wraps: `git lfs env`
 */
export async function lfsEnv(repo: WorktreeRepo, opts?: ExecOpts): Promise<LfsEnvInfo> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const result = await runner.runOrThrow(context, ['lfs', 'env'], {
    signal: opts?.signal,
  });

  // A field Git LFS did not print is left out (no remote, for example, prints no endpoint).
  const info: LfsEnvInfo = {};

  // Lines are not trimmed: a path may end in spaces, and the SSH endpoint line is indented.
  // git-lfs indents an SSH line under each endpoint: only the one under the default endpoint is
  // that endpoint's.
  let previous = '';
  for (const line of outputLines(result.stdout)) {
    const preceding = previous;
    previous = line;
    if (line.startsWith('git version')) {
      info.gitVersion = line.replace('git version ', '').trim();
    } else if (line.startsWith('git-lfs/')) {
      const version = line.split(' ')[0]?.replace('git-lfs/', '');
      if (version) {
        info.lfsVersion = version;
      }
    } else if (line.startsWith('Endpoint=')) {
      info.endpoint = line.replace('Endpoint=', '').trim();
    } else if (line.startsWith('  SSH=')) {
      if (!preceding.startsWith('Endpoint=')) {
        continue;
      }
      info.sshEndpoint = line.replace('  SSH=', '').trim();
    } else if (line.startsWith('LocalWorkingDir=')) {
      info.localWorkingDir = line.slice('LocalWorkingDir='.length);
    } else if (line.startsWith('LocalGitDir=')) {
      info.localGitDir = line.slice('LocalGitDir='.length);
    } else if (line.startsWith('LocalGitStorageDir=')) {
      info.localGitStorageDir = line.slice('LocalGitStorageDir='.length);
    } else if (line.startsWith('LocalMediaDir=')) {
      info.localMediaDir = line.slice('LocalMediaDir='.length);
    } else if (line.startsWith('LocalReferenceDirs=')) {
      info.localReferenceDirs = line.slice('LocalReferenceDirs='.length);
    } else if (line.startsWith('TempDir=')) {
      info.tempDir = line.slice('TempDir='.length);
    } else if (line.startsWith('ConcurrentTransfers=')) {
      info.concurrentTransfers = Number.parseInt(
        line.replace('ConcurrentTransfers=', '').trim(),
        10,
      );
    } else if (line.startsWith('TusTransfers=')) {
      info.tusTransfers = line.replace('TusTransfers=', '').trim() === 'true';
    } else if (line.startsWith('BasicTransfersOnly=')) {
      info.basicTransfersOnly = line.replace('BasicTransfersOnly=', '').trim() === 'true';
    } else if (line.startsWith('SkipDownloadErrors=')) {
      info.skipDownloadErrors = line.replace('SkipDownloadErrors=', '').trim() === 'true';
    } else if (line.startsWith('FetchRecentAlways=')) {
      info.fetchRecentAlways = line.replace('FetchRecentAlways=', '').trim() === 'true';
    } else if (line.startsWith('FetchRecentRefsDays=')) {
      info.fetchRecentRefsDays = Number.parseInt(
        line.replace('FetchRecentRefsDays=', '').trim(),
        10,
      );
    } else if (line.startsWith('FetchRecentCommitsDays=')) {
      info.fetchRecentCommitsDays = Number.parseInt(
        line.replace('FetchRecentCommitsDays=', '').trim(),
        10,
      );
    } else if (line.startsWith('FetchRecentRefsIncludeRemotes=')) {
      info.fetchRecentRefsIncludeRemotes =
        line.replace('FetchRecentRefsIncludeRemotes=', '').trim() === 'true';
    } else if (line.startsWith('PruneOffsetDays=')) {
      info.pruneOffsetDays = Number.parseInt(line.replace('PruneOffsetDays=', '').trim(), 10);
    } else if (line.startsWith('PruneVerifyRemoteAlways=')) {
      info.pruneVerifyRemoteAlways = line.replace('PruneVerifyRemoteAlways=', '').trim() === 'true';
    } else if (line.startsWith('PruneRemoteName=')) {
      info.pruneRemoteName = line.replace('PruneRemoteName=', '').trim();
    } else if (line.startsWith('AccessDownload=')) {
      info.accessDownload = line.replace('AccessDownload=', '').trim();
    } else if (line.startsWith('AccessUpload=')) {
      info.accessUpload = line.replace('AccessUpload=', '').trim();
    }
  }

  return info;
}

/**
 * Get Git LFS version
 *
 * Wraps: `git lfs version`
 *
 * @returns The version number (e.g. "3.4.0" for "git-lfs/3.4.0 (GitHub; linux amd64; go 1.21.1)"),
 *   with a repository or a context alike
 */
export async function lfsVersion(
  target: WorktreeRepo | GitContext,
  opts?: ExecOpts,
): Promise<string> {
  if (isGitContext(target)) {
    return await lfsVersionInContext(target, opts);
  }
  const { runner: repoRunner, context } = repoStateOf(target, 'worktreeOrContext');
  const runner = repoRunner.forCall(opts?.env);
  const result = await runner.runOrThrow(context, ['lfs', 'version'], {
    signal: opts?.signal,
  });

  return parseLfsVersion(result.stdout);
}
