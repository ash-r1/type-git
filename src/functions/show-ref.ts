import type { ShowRefEntry, ShowRefOpts, WorktreeRepo } from '../core/repo.js';
import { type ExecOpts, GitError } from '../core/types.js';
import { reportsGitError } from '../internal/git-stderr.js';
import { repoStateOf } from '../internal/repo-state.js';
import { parseLines } from '../parsers/index.js';
import { untranslatedTextDomainDir } from '../runner/cli-runner.js';
import { checkedPathList } from './shared.js';

const PEELED_SUFFIX = '^{}';

/**
 * List refs
 *
 * Wraps: `git show-ref [--heads] [--tags] [--head] [--dereference] [--] [<pattern>...]`
 *
 * Returns the refs in Git's order (`HEAD` first, then by name), or an empty array when no ref
 * matches (Git exits with 1). A symbolic ref whose target is missing is left out. Any other
 * failure throws `GitError`, including a listed ref that points at a missing object (Git before
 * 2.43 only reports such a ref on stderr, and this throws on that too).
 *
 * @example
 * ```typescript
 * const tags = await plumbing.showRef(repo, { tags: true, dereference: true });
 * // [{ name: 'refs/tags/v1', hash: '…', peeled: '…' }]
 * ```
 */
export async function showRef(
  repo: WorktreeRepo,
  opts?: ShowRefOpts & ExecOpts,
): Promise<ShowRefEntry[]> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  const args = ['show-ref'];
  if (opts?.head) {
    args.push('--head');
  }
  // --heads rather than --branches: Git 2.46 renamed it and still accepts the old spelling.
  if (opts?.branches) {
    args.push('--heads');
  }
  if (opts?.tags) {
    args.push('--tags');
  }
  if (opts?.dereference) {
    args.push('--dereference');
  }
  if (opts?.patterns && opts.patterns.length > 0) {
    args.push('--', ...checkedPathList('showRef', 'patterns', opts.patterns));
  }

  // Exit 1 with no output means nothing matched, unless Git reported an error: Git before 2.43
  // exits 1 with `error: ... does not point to a valid object!` when only a broken ref matched.
  const result = await runner.run(context, args, {
    signal: opts?.signal,
    env: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() },
  });
  if (
    result.exitCode === 1 &&
    !result.aborted &&
    !result.signal &&
    result.stdout === '' &&
    !reportsGitError(result.stderr)
  ) {
    return [];
  }
  runner.checkResult(context, args, result);
  if (reportsGitError(result.stderr)) {
    // Git before 2.43 reports a ref that points at a missing object and lists the others.
    throw new GitError('NonZeroExit', `git show-ref reported an error: ${result.stderr.trim()}`, {
      argv: ['git', ...args],
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }

  const entries: ShowRefEntry[] = [];
  const byName = new Map<string, ShowRefEntry>();
  for (const line of parseLines(result.stdout)) {
    const space = line.indexOf(' ');
    if (space <= 0) {
      continue;
    }
    const hash = line.slice(0, space);
    const name = line.slice(space + 1);
    if (name.endsWith(PEELED_SUFFIX)) {
      const target = byName.get(name.slice(0, -PEELED_SUFFIX.length));
      if (target) {
        target.peeled = hash;
      }
      continue;
    }
    const entry: ShowRefEntry = { name, hash };
    entries.push(entry);
    byName.set(name, entry);
  }
  return entries;
}
