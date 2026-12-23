import { checkedOperand, checkedOptionValue } from '../core/operands.js';
import type { SymbolicRefReadOpts, SymbolicRefSetOpts, WorktreeRepo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

/**
 * refs.c:refname_is_safe, which Git 2.56 applies before writing a symbolic ref: a name below
 * `refs/` with no empty, `.` or `..` component, or a top-level name of capitals and `_` such
 * as `HEAD`. Older Git writes other names as files, even outside the repository.
 */
function checkedSymbolicRefName(name: string): string {
  const rest = name.startsWith('refs/') ? name.slice('refs/'.length) : undefined;
  // A backslash is a path separator on Windows, so it could step out of refs/ there; no valid
  // ref name holds one.
  const safe = name.includes('\\')
    ? false
    : rest === undefined
      ? /^[A-Z_]+$/.test(name)
      : rest !== '' &&
        rest.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
  if (!safe) {
    throw new GitArgumentError(
      `symbolicRef: name must be HEAD-like (capitals and _) or below refs/ without empty, . or .. ` +
        `components (got ${JSON.stringify(name)})`,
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
  repo: WorktreeRepo,
  name: string,
  newRef?: undefined,
  opts?: SymbolicRefReadOpts & ExecOpts,
): Promise<string | undefined>;

export function symbolicRef(
  repo: WorktreeRepo,
  name: string,
  newRef: string,
  opts?: SymbolicRefSetOpts & ExecOpts,
): Promise<undefined>;

export function symbolicRef(
  repo: WorktreeRepo,
  name: string,
  newRef?: string,
  opts?: SymbolicRefReadOpts & SymbolicRefSetOpts & ExecOpts,
): Promise<string | undefined>;

export async function symbolicRef(
  repo: WorktreeRepo,
  name: string,
  newRef?: string,
  opts?: SymbolicRefReadOpts & SymbolicRefSetOpts & ExecOpts,
): Promise<string | undefined> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  if (newRef !== undefined) {
    // Set the symbolic ref
    const args = ['symbolic-ref'];
    if (opts?.reason !== undefined) {
      args.push('-m', checkedOptionValue('symbolicRef', 'reason', opts.reason));
    }
    args.push(checkedSymbolicRefName(name), checkedOperand('symbolicRef', 'ref', newRef));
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

  return result.stdout.trim();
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
export async function symbolicRefDelete(
  repo: WorktreeRepo,
  name: string,
  opts?: ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  await runner.runOrThrow(
    context,
    ['symbolic-ref', '--delete', checkedOperand('symbolicRefDelete', 'name', name)],
    { signal: opts?.signal },
  );
}
