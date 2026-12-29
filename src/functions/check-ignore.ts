import type { CheckIgnoreOpts, WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { checkedPathList } from './shared.js';

/**
 * Return the paths that `.gitignore` rules (and `info/exclude`, `core.excludesFile`) ignore
 *
 * Wraps: `git check-ignore -v -z --stdin [--no-index]`, sending `paths` on standard input
 *
 * Returns the ignored paths in input order, or an empty array when none is ignored (Git exits
 * with 1). A path that a negated pattern (`!keep.log`) re-includes is not ignored, on every
 * supported Git version. Tracked files are never reported as ignored unless `noIndex` is set.
 * Each path is matched literally: a leading `:` is not read as pathspec magic. A path outside
 * the repository, an empty path, or a cancelled call throws `GitError`.
 *
 * @example
 * ```typescript
 * const ignored = await plumbing.checkIgnore(repo, ['dist/app.js', 'src/app.ts']); // ['dist/app.js']
 * ```
 */
export async function checkIgnore(
  repo: WorktreeRepo,
  paths: readonly string[],
  opts?: CheckIgnoreOpts & ExecOpts,
): Promise<string[]> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  const runner = repoRunner.forCall(opts?.env);
  // Copy before awaiting, so a caller that changes its array cannot change the mapping.
  const inputs = [...checkedPathList('checkIgnore', 'paths', paths)];
  // A cancelled call still goes to the runner, which throws GitError for it.
  if (inputs.length === 0 && !opts?.signal?.aborted) {
    return [];
  }
  // `-v` reports the matching pattern, so a path matched by a negated pattern (`!keep.log`) can
  // be left out: older Git (such as 2.25) also prints such a path without `-v`.
  const args = ['check-ignore', '-v', '-z', '--stdin'];
  if (opts?.noIndex) {
    args.push('--no-index');
  }
  // Git reads each line as a pathspec, so a leading `:` would start pathspec magic. `./` keeps
  // such a path literal; Git echoes the path as sent, so map the answers back by position.
  const sent = inputs.map((path) => (path.startsWith(':') ? `./${path}` : path));
  const result = await runner.run(context, args, {
    signal: opts?.signal,
    // check-ignore refuses GIT_LITERAL_PATHSPECS (`literalPathspecs: true`); the `./` above
    // already keeps each path literal.
    env: { GIT_LITERAL_PATHSPECS: '0' },
    stdin: sent.map((path) => `${path}\0`).join(''),
  });
  if (result.exitCode === 1 && !result.aborted && !result.signal) {
    return [];
  }
  runner.checkResult(context, args, result);
  // Each answer is four NUL-terminated fields: source, line number, pattern and path. A negated
  // pattern starts with `!` (a literal leading `!` stays escaped as `\!`).
  const fields = result.stdout.split('\0');
  const ignored: string[] = [];
  let next = 0;
  for (let i = 0; i + 3 < fields.length; i += 4) {
    const pattern = fields[i + 2] as string;
    const answer = fields[i + 3] as string;
    while (next < sent.length && sent[next] !== answer) {
      next++;
    }
    // Git answers in input order; an answer that matches no input is reported as Git wrote it.
    const path = next < sent.length ? (inputs[next] as string) : answer;
    next++;
    if (!pattern.startsWith('!')) {
      ignored.push(path);
    }
  }
  return ignored;
}
