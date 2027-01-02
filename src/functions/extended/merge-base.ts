import type { Repo } from '../../core/repo.js';
import { type ExecOpts, GitError } from '../../core/types.js';
import { reportsGitError, withoutStaleAlternates } from '../../internal/git-stderr.js';
import { repoStateOf } from '../../internal/repo-state.js';
import { untranslatedTextDomainDir } from '../../runner/cli-runner.js';
import { forkPointArgv, mergeBaseList } from '../merge-base.js';

/**
 * The point where `commit` forked from `ref`, telling "no fork point" from a damaged repository
 *
 * Runs `git merge-base --fork-point <ref> [<commit>]`, as `mergeBaseForkPoint` does, and,
 * when Git finds no fork point, also `git merge-base <ref> <commit>`: Git's `--fork-point` also
 * answers "none" when it cannot read `commit` (with nothing on stderr) or a commit in its walk,
 * while plain `merge-base` fails for both and exits 1 only for unrelated histories. A `ref` named
 * like an object id would be read as that object by the second process, so then only `commit` is
 * checked.
 *
 * `commit` defaults to `HEAD`. Returns `undefined` when there is no fork point: neither `ref` nor
 * its reflog holds an ancestor of `commit`. A `ref` that names no ref or is ambiguous, a `commit`
 * that does not resolve to a commit, or history between them that cannot be read throws
 * `GitError`. Git before 2.56 reports a commit it cannot read in the walk from an older reflog
 * entry, or a parent there that is not a commit, like a skipped entry, so in a damaged repository
 * it can still answer `undefined` there; Git 2.56 fails.
 *
 * @example
 * ```typescript
 * const base = await plumbing.mergeBaseForkPointEx(repo, 'origin/main', 'topic');
 * ```
 */
export async function mergeBaseForkPointEx(
  repo: Repo,
  ref: string,
  commit?: string,
  opts?: ExecOpts,
): Promise<string | undefined> {
  const args = forkPointArgv('mergeBaseForkPointEx', ref, commit);
  const [point] = await mergeBaseList(repo, args, opts, { skipsUnreadable: true });
  if (point === undefined) {
    const { runner: repoRunner, context } = repoStateOf(repo);
    const runner = repoRunner.forCall(opts?.env);
    const commitArg = commit === undefined ? 'HEAD' : (args[3] as string);
    const check = [
      'merge-base',
      /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(ref) ? commitArg : (args[2] as string),
      commitArg,
    ];
    const result = await runner.run(context, check, {
      signal: opts?.signal,
      env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
    });
    if (
      result.aborted ||
      result.signal ||
      (result.exitCode !== 0 &&
        !(result.exitCode === 1 && !reportsGitError(withoutStaleAlternates(result.stderr))))
    ) {
      runner.checkResult(context, check, result);
      throw new GitError('NonZeroExit', `git merge-base failed: ${result.stderr.trim()}`, {
        argv: ['git', ...check],
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
      });
    }
  }
  return point;
}
