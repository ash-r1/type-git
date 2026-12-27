import type { CommitLiterals } from '../../core/literal-values.js';
import type { CommitOpts, CommitResult, WorktreeRepo } from '../../core/repo.js';
import { type ExecOpts, GitError } from '../../core/types.js';
import { repoStateOf } from '../../internal/repo-state.js';
import { outputLine, parseRecords } from '../../parsers/index.js';
import { branchCurrent } from '../branch.js';
import { commit } from '../commit.js';

/**
 * Create a commit and read it back
 *
 * Runs `git commit`, then `git rev-parse HEAD`, `git symbolic-ref` (the branch),
 * `git diff-tree -m --numstat` (the counts) and `git log -1 --encoding=UTF-8 --format=%s <hash>`
 * (the subject). Use `commit()` to run Git once.
 *
 * For a merge commit, `filesChanged`, `insertions` and `deletions` count the changes against the
 * first parent: what the merge brought into the branch, as `git merge` prints in its summary.
 *
 * @example
 * ```typescript
 * const result = await git.commitEx(repo, { message: 'feat: add new feature' });
 * console.log(result.hash, result.filesChanged);
 * ```
 *
 * Literal option values are checked as in `commit()`.
 */
export function commitEx<
  Author extends string | undefined = string | undefined,
  CommitDate extends string | undefined = string | undefined,
  Fixup extends string | undefined = string | undefined,
>(
  repo: WorktreeRepo,
  opts?: CommitOpts & ExecOpts & CommitLiterals<Author, CommitDate, Fixup>,
): Promise<CommitResult>;
export async function commitEx(
  repo: WorktreeRepo,
  opts?: CommitOpts & ExecOpts,
): Promise<CommitResult> {
  const { runner, context } = repoStateOf(repo, 'worktree');
  await commit(repo, opts);
  const signal = opts?.signal;

  const hash = (await runner.runOrThrow(context, ['rev-parse', 'HEAD'], { signal })).stdout.trim();
  const branch = (await branchCurrent(repo, { signal })) ?? 'HEAD';

  const stats = await runner.runOrThrow(
    context,
    // -m: a merge has one diff per parent, each after a record holding the commit hash; only the
    // first (against the first parent) is counted. --diff-merges=first-parent needs Git 2.31.
    ['diff-tree', '--root', '-m', '--numstat', '-r', '-z', '-M', hash],
    { signal },
  );
  let filesChanged = 0;
  let insertions = 0;
  let deletions = 0;
  const records = parseRecords(stats.stdout);
  let parents = 0;
  // biome-ignore lint/style/useForOf: rename records consume two additional paths
  for (let i = 0; i < records.length; i++) {
    const record = records[i]!;
    if (record === hash) {
      // A numstat record holds tabs, so this is the record before one parent's diff.
      parents++;
      if (parents > 1) {
        break;
      }
      continue;
    }
    const match = record.match(/^(\d+|-)\t(\d+|-)\t([\s\S]*)$/);
    if (!match) {
      throw new GitError('ParseError', 'Invalid commit numstat record');
    }
    filesChanged++;
    if (match[1] !== '-') {
      insertions += Number(match[1]);
    }
    if (match[2] !== '-') {
      deletions += Number(match[2]);
    }
    if (match[3] === '') {
      i += 2; // Rename source and destination are separate NUL records.
    }
  }

  // --encoding=UTF-8: i18n.logOutputEncoding would print the subject in another encoding, which
  // reads back garbled. Only the line ending is removed: the subject can start with whitespace.
  const summary = outputLine(
    (
      await runner.runOrThrow(
        context,
        ['log', '-1', '--no-show-signature', '--encoding=UTF-8', '--format=%s', hash],
        { signal },
      )
    ).stdout,
  );

  return { hash, branch, summary, filesChanged, insertions, deletions };
}
