import { checkedOperand } from '../core/operands.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf, type WorktreeRepoHandle } from '../internal/repo-state.js';

/**
 * Read or modify symbolic refs
 */
export function symbolicRef(
  repo: WorktreeRepoHandle,
  name: string,
  newRef?: undefined,
  opts?: ExecOpts,
): Promise<string | undefined>;

export function symbolicRef(
  repo: WorktreeRepoHandle,
  name: string,
  newRef: string,
  opts?: ExecOpts,
): Promise<undefined>;

export function symbolicRef(
  repo: WorktreeRepoHandle,
  name: string,
  newRef?: string,
  opts?: ExecOpts,
): Promise<string | undefined>;

export async function symbolicRef(
  repo: WorktreeRepoHandle,
  name: string,
  newRef?: string,
  opts?: ExecOpts,
): Promise<string | undefined> {
  const { runner, context } = repoStateOf(repo);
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
