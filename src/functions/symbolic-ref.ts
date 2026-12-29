import { validRefnameFormat } from '../constraints/refname.js';
import { checkedOperand, checkedOptionValue } from '../core/operands.js';
import type { Repo, SymbolicRefReadOpts, SymbolicRefSetOpts } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { outputLine } from '../parsers/index.js';

/** Pseudorefs Git 2.56 refuses to turn into symbolic refs; older Git overwrites them. */
const PSEUDOREFS = new Set(['FETCH_HEAD', 'MERGE_HEAD']);
/**
 * Files and directories in a Git directory that are not refs. Git can overwrite such a file with
 * a symbolic ref (Git 2.43 whatever it holds, other versions when its content reads as a ref),
 * also through a case-insensitive file system, as `CONFIG` for `config`.
 */
const GIT_DIR_ENTRIES = new Set([
  'CONFIG',
  'DESCRIPTION',
  'HOOKS',
  'INFO',
  'OBJECTS',
  'REFS',
  'LOGS',
  'INDEX',
  'MODULES',
  'WORKTREES',
  'SHALLOW',
  'COMMONDIR',
  'GITDIR',
  'LFS',
  'BRANCHES',
  'REMOTES',
  'SEQUENCER',
  'REFTABLE',
  'MERGE_MSG',
  'MERGE_MODE',
  'SQUASH_MSG',
  'COMMIT_EDITMSG',
  'TAG_EDITMSG',
  'NOTES_EDITMSG',
  'EDIT_DESCRIPTION',
  'MERGE_RR',
  'NOTES_MERGE_WORKTREE',
  'LOCKED',
  'SVN',
  'REPLACE_EDITOBJ',
]);
/** Bisect state files are not refs, except these two, which are. */
const BISECT_REFS = new Set(['BISECT_HEAD', 'BISECT_EXPECTED_REV']);

function isGitStateFile(name: string): boolean {
  return (
    GIT_DIR_ENTRIES.has(name) ||
    /_(?:MSG|EDITMSG|LOG)$/.test(name) ||
    (name.startsWith('BISECT_') && !BISECT_REFS.has(name))
  );
}

/**
 * The names Git 2.56 writes as symbolic refs: a top-level name of capitals and `_` such as
 * `HEAD` (refs.c:refname_is_safe), other than `FETCH_HEAD` and `MERGE_HEAD`, or a valid ref name
 * below `refs/` (check-ref-format rules, which also keep out empty, `.` and `..` components and
 * backslashes). Older Git writes other names as files, even outside the repository, and a
 * malformed name below `refs/` breaks every later `show-ref`.
 */
function checkedSymbolicRefName(name: string): string {
  const safe = name.startsWith('refs/')
    ? name.length > 'refs/'.length && validRefnameFormat(name)
    : /^[A-Z_]+$/.test(name) && !PSEUDOREFS.has(name) && !isGitStateFile(name);
  if (!safe) {
    throw new GitArgumentError(
      'symbolicRef: name must be HEAD-like (capitals and _, not FETCH_HEAD, MERGE_HEAD or a Git ' +
        'state file such as CONFIG or BISECT_LOG) or a valid ref name below refs/ ' +
        `(got ${JSON.stringify(name)})`,
    );
  }
  return name;
}

/**
 * Read a symbolic ref
 *
 * Wraps: `git symbolic-ref --quiet <name>`
 *
 * Returns the full name of the ref that `name` points to, or `undefined` when `name` is not a
 * symbolic ref (for example a detached `HEAD`) or does not exist (Git exits with 1). A symbolic
 * ref whose target does not exist returns that target. Other failures, such as an invalid ref
 * name or a symbolic ref loop (Git exits with 128), still throw `GitError`.
 *
 * With `newRef`, sets `name` to point at `newRef` instead (`git symbolic-ref <name> <ref>`).
 *
 * @example
 * ```typescript
 * // Read what HEAD points to ('refs/heads/main'), or undefined when HEAD is detached
 * const branch = await plumbing.symbolicRef(repo, 'HEAD');
 * // The short name ('main')
 * const short = await plumbing.symbolicRef(repo, 'HEAD', undefined, { short: true });
 * ```
 */
export function symbolicRef(
  repo: Repo,
  name: string,
  newRef?: undefined,
  opts?: SymbolicRefReadOpts & ExecOpts,
): Promise<string | undefined>;

export function symbolicRef(
  repo: Repo,
  name: string,
  newRef: string,
  opts?: SymbolicRefSetOpts & ExecOpts,
): Promise<undefined>;

export function symbolicRef(
  repo: Repo,
  name: string,
  newRef?: string,
  opts?: SymbolicRefReadOpts & SymbolicRefSetOpts & ExecOpts,
): Promise<string | undefined>;

export async function symbolicRef(
  repo: Repo,
  name: string,
  newRef?: string,
  opts?: SymbolicRefReadOpts & SymbolicRefSetOpts & ExecOpts,
): Promise<string | undefined> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  if (newRef !== undefined) {
    // Set the symbolic ref
    const args = ['symbolic-ref'];
    if (opts?.reason !== undefined) {
      args.push('-m', checkedOptionValue('symbolicRef', 'reason', opts.reason));
    }
    const target = checkedOperand('symbolicRef', 'ref', newRef);
    // Git 2.43+ refuses an invalid target (builtin/symbolic-ref.c); older Git writes it as is.
    if (!validRefnameFormat(target, true)) {
      throw new GitArgumentError(
        `symbolicRef: ref must be a valid ref name (got ${JSON.stringify(target)})`,
      );
    }
    args.push(checkedSymbolicRefName(name), target);
    await runner.runOrThrow(context, args, {
      signal: opts?.signal,
    });
    return undefined;
  }

  // Read the symbolic ref. With --quiet, Git exits with 1 (and prints nothing) when `name` is
  // not a symbolic ref or does not exist; other failures exit with 128.
  const args = ['symbolic-ref', '--quiet'];
  if (opts?.short) {
    args.push('--short');
  }
  // Recursing is the default on every version; only Git 2.39+ knows --[no-]recurse.
  if (opts?.recurse === false) {
    args.push('--no-recurse');
  }
  args.push(checkedOperand('symbolicRef', 'name', name));
  const result = await runner.run(context, args, {
    signal: opts?.signal,
  });
  if (result.exitCode === 1 && !result.aborted && !result.signal) {
    return undefined;
  }
  runner.checkResult(context, args, result);

  return outputLine(result.stdout);
}

/**
 * Delete a symbolic ref
 *
 * Wraps: `git symbolic-ref --delete <name>`
 *
 * Deletes `name` itself, not the ref it points to. Git refuses (`GitError`) when `name` is not a
 * symbolic ref and when it is `HEAD`.
 *
 * @example
 * ```typescript
 * await plumbing.symbolicRefDelete(repo, 'refs/remotes/origin/HEAD');
 * ```
 */
export async function symbolicRefDelete(repo: Repo, name: string, opts?: ExecOpts): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    ['symbolic-ref', '--delete', checkedOperand('symbolicRefDelete', 'name', name)],
    { signal: opts?.signal },
  );
}
