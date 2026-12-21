import { checkedOperand } from '../core/operands.js';
import type { WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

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
 * @example
 * ```typescript
 * // Read what HEAD points to ('refs/heads/main'), or undefined when HEAD is detached
 * const branch = await plumbing.symbolicRef(repo, 'HEAD');
 * ```
 */
export function symbolicRef(
  repo: WorktreeRepo,
  name: string,
  newRef?: undefined,
  opts?: ExecOpts,
): Promise<string | undefined>;

export function symbolicRef(
  repo: WorktreeRepo,
  name: string,
  newRef: string,
  opts?: ExecOpts,
): Promise<undefined>;

export function symbolicRef(
  repo: WorktreeRepo,
  name: string,
  newRef?: string,
  opts?: ExecOpts,
): Promise<string | undefined>;

export async function symbolicRef(
  repo: WorktreeRepo,
  name: string,
  newRef?: string,
  opts?: ExecOpts,
): Promise<string | undefined> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  if (newRef !== undefined) {
    // Set the symbolic ref
    await runner.runOrThrow(
      context,
      [
        'symbolic-ref',
        checkedOperand('symbolicRef', 'name', name),
        checkedOperand('symbolicRef', 'ref', newRef),
      ],
      {
        signal: opts?.signal,
      },
    );
    return undefined;
  }

  // Read the symbolic ref. With --quiet, Git exits with 1 (and prints nothing) when `name` is
  // not a symbolic ref or does not exist; other failures exit with 128.
  const args = ['symbolic-ref', '--quiet', checkedOperand('symbolicRef', 'name', name)];
  const result = await runner.run(context, args, {
    signal: opts?.signal,
  });
  if (result.exitCode === 1 && !result.aborted && !result.signal) {
    return undefined;
  }
  runner.checkResult(context, args, result);

  return result.stdout.trim();
}
