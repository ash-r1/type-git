import { checkedRevision } from '../core/operands.js';
import type { MergeBaseOpts, Repo } from '../core/repo.js';
import { type ExecOpts, GitArgumentError, GitError } from '../core/types.js';
import { reportsGitError } from '../internal/git-stderr.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseLines } from '../parsers/index.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';
import { exitCodeAnswer } from './shared.js';

/**
 * Whether `ancestor` is an ancestor of `descendant` (a commit counts as its own ancestor)
 *
 * Wraps: `git merge-base --is-ancestor <ancestor> <descendant>`
 *
 * Git answers with its exit code: 0 is `true` and 1 is `false`. Any other failure, such as a
 * revision that does not resolve to a commit (exit 128) or a cancelled call, throws `GitError`.
 *
 * @example
 * ```typescript
 * if (await plumbing.isAncestor(repo, 'origin/main', 'HEAD')) {
 *   // HEAD already contains origin/main: a fast-forward push is possible
 * }
 * ```
 */
export async function isAncestor(
  repo: Repo,
  ancestor: string,
  descendant: string,
  opts?: ExecOpts,
): Promise<boolean> {
  return await exitCodeAnswer(
    repo,
    [
      'merge-base',
      '--is-ancestor',
      checkedRevision('isAncestor', 'ancestor', ancestor),
      checkedRevision('isAncestor', 'descendant', descendant),
    ],
    true,
    opts,
  );
}

/**
 * Run a merge-base mode that lists commits. Exit 1 with no output means none, unless Git also
 * reported an error: older Git exits 1 when it cannot read a commit, and a non-commit `commit`
 * of --fork-point exits 1 too, so an `error:`/`fatal:` line on stderr throws. Warnings (such as
 * an ambiguous refname, over several lines) and trace lines do not, nor does the line for a
 * stale alternates entry. On exit 0, Git before 2.56 can report a commit it cannot read or parse
 * and still list commits it could not walk past, so those lines throw; other error lines there
 * (such as a damaged commit-graph file, which Git falls back from) leave the answer correct.
 * With `skipsUnreadable` (--fork-point, which skips reflog
 * entries whose commit is gone or that are not commits, such as an annotated tag, and reports
 * each as `error: Could not read <hash>` or `error: Object <hash> not a commit`), such lines
 * are not errors.
 */
/**
 * Drop the lines Git prints for an alternates entry whose directory is gone (as left by a
 * `--reference` clone whose reference was removed); Git goes on and answers correctly.
 */
function withoutStaleAlternates(stderr: string): string {
  return stderr.replace(
    /^error: (?:object directory [\s\S]*? does not exist; check [^\n]*alternates|unable to normalize alternate object path: [^\n]*)$\n?/gm,
    '',
  );
}

/** Git's reports of a commit it cannot read or parse (commit.c), which make a listed answer wrong. */
const DAMAGED_COMMIT =
  /^error: (?:(?:Could not read|could not parse commit|bogus commit object|bad parents in commit|bad tree pointer(?: [0-9a-f]+)? in commit) [0-9a-f]+|Object [0-9a-f]+ not a commit)$/m;

async function mergeBaseList(
  repo: Repo,
  args: string[],
  opts: ExecOpts | undefined,
  mode: { skipsUnreadable?: boolean } = {},
): Promise<string[]> {
  const { runner, context } = repoStateOf(repo);
  const result = await runner.run(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  const stderr = withoutStaleAlternates(
    mode.skipsUnreadable
      ? result.stderr.replace(
          /^error: (?:Could not read [0-9a-f]+|Object [0-9a-f]+ not a commit)$\n?/gm,
          '',
        )
      : result.stderr,
  );
  if (
    result.exitCode === 1 &&
    !result.aborted &&
    !result.signal &&
    result.stdout === '' &&
    !reportsGitError(stderr)
  ) {
    return [];
  }
  runner.checkResult(context, args, result);
  if (DAMAGED_COMMIT.test(stderr)) {
    throw new GitError('NonZeroExit', `git ${args[0]} reported an error: ${result.stderr.trim()}`, {
      argv: ['git', ...args],
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }
  return parseLines(result.stdout);
}

function checkedCommits(command: string, commits: readonly string[], min: number): string[] {
  if (
    !Array.isArray(commits) ||
    commits.length < min ||
    commits.some((commit) => typeof commit !== 'string')
  ) {
    throw new GitArgumentError(`${command}: commits must hold at least ${min} revision strings`);
  }
  return commits.map((commit, index) => checkedRevision(command, `commits[${index}]`, commit));
}

/**
 * Best common ancestors of commits, for a merge
 *
 * Wraps: `git merge-base [--all] <commit> <commit>...`
 *
 * With two commits, returns a best common ancestor of them. With more, returns a best common
 * ancestor of the first and a hypothetical merge of the rest (use `mergeBaseOctopus` for the
 * ancestor of all of them). Returns one commit, every best ancestor with `all` (in no particular
 * order), or an empty array when the histories are unrelated (Git exits with 1). Other failures,
 * including a commit Git cannot read, throw `GitError`.
 *
 * @example
 * ```typescript
 * const [base] = await plumbing.mergeBase(repo, ['main', 'topic']);
 * ```
 */
export async function mergeBase(
  repo: Repo,
  commits: readonly [string, string, ...string[]],
  opts?: MergeBaseOpts & ExecOpts,
): Promise<string[]> {
  const args = ['merge-base'];
  if (opts?.all) {
    args.push('--all');
  }
  args.push(...checkedCommits('mergeBase', commits, 2));
  return await mergeBaseList(repo, args, opts);
}

/**
 * Best common ancestors of all the commits, for an octopus merge
 *
 * Wraps: `git merge-base --octopus [--all] <commit>...`
 *
 * Returns one commit, every best ancestor with `all` (in no particular order), or an empty array
 * when there is none (Git exits with 1). Other failures throw `GitError`.
 */
export async function mergeBaseOctopus(
  repo: Repo,
  commits: readonly [string, ...string[]],
  opts?: MergeBaseOpts & ExecOpts,
): Promise<string[]> {
  const args = ['merge-base', '--octopus'];
  if (opts?.all) {
    args.push('--all');
  }
  args.push(...checkedCommits('mergeBaseOctopus', commits, 1));
  return await mergeBaseList(repo, args, opts);
}

/**
 * The commits that are not reachable from any other of the given commits
 *
 * Wraps: `git merge-base --independent <commit>...`
 *
 * Returns the commits as full object names, in the order given, without duplicates. Git always
 * lists at least one commit, so it never returns an empty array.
 */
export async function mergeBaseIndependent(
  repo: Repo,
  commits: readonly [string, ...string[]],
  opts?: ExecOpts,
): Promise<string[]> {
  return await mergeBaseList(
    repo,
    ['merge-base', '--independent', ...checkedCommits('mergeBaseIndependent', commits, 1)],
    opts,
  );
}

/**
 * The point where `commit` forked from `ref`, using the reflog of `ref`
 *
 * Wraps: `git merge-base --fork-point <ref> [<commit>]`
 *
 * `commit` defaults to `HEAD`. Returns `undefined` when Git finds no fork point (exit 1): when
 * neither `ref` nor its reflog holds an ancestor of `commit`. A `ref` that names no ref or is
 * ambiguous, or a `commit` that does not resolve to a commit, throws `GitError`. Reflog entries
 * whose commit is gone (after a history rewrite and gc) are skipped, as Git skips them. Before
 * answering `undefined`, plain `merge-base` checks that `commit` and the history between `ref`
 * and `commit` can be read. Git before 2.56 reports a commit it cannot read in the walk from an
 * older reflog entry, or a parent there that is not a commit, like a skipped entry, so in a
 * damaged repository it can still answer `undefined` there; Git 2.56 fails.
 *
 * @example
 * ```typescript
 * const base = await plumbing.mergeBaseForkPoint(repo, 'origin/main', 'topic');
 * ```
 */
export async function mergeBaseForkPoint(
  repo: Repo,
  ref: string,
  commit?: string,
  opts?: ExecOpts,
): Promise<string | undefined> {
  const args = ['merge-base', '--fork-point', checkedRevision('mergeBaseForkPoint', 'ref', ref)];
  if (commit !== undefined) {
    args.push(checkedRevision('mergeBaseForkPoint', 'commit', commit));
  }
  const [point] = await mergeBaseList(repo, args, opts, { skipsUnreadable: true });
  if (point === undefined) {
    // Git also answers "none" when it cannot read `commit` (with nothing on stderr) or a commit
    // in the walk (with the line skipped above, before Git 2.56). Plain merge-base fails on both
    // and exits 1 only for unrelated histories. A ref named like an object id would be read as
    // that object here, so then only `commit` is checked.
    const { runner, context } = repoStateOf(repo);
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
