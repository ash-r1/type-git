import { checkedOperand } from '../core/operands.js';
import type { MvOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';

/**
 * Move or rename files
 *
 * Wraps: `git mv`
 *
 * @example
 * ```typescript
 * await git.mv(repo, 'old-name.txt', 'new-name.txt');
 * ```
 */
export async function mv(
  repo: WorktreeRepo,
  source: string,
  destination: string,
  opts?: MvOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  const args = ['mv'];

  if (opts?.force) {
    args.push('-f');
  }

  if (opts?.dryRun) {
    args.push('-n');
  }

  // New options
  if (opts?.verbose) {
    args.push('-v');
  }

  if (opts?.skipErrors) {
    args.push('-k');
  }

  if (opts?.sparse) {
    args.push('--sparse');
  }

  args.push(
    checkedOperand('mv', 'source', source),
    checkedOperand('mv', 'destination', destination),
  );

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}
