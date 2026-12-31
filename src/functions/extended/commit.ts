import type { CommitLiterals } from '../../core/literal-values.js';
import type { CommitOpts, CommitResult, WorktreeRepo } from '../../core/repo.js';
import { type ExecOpts, GitError, type PathspecStdinOpts } from '../../core/types.js';
import { EXEC_OPTION_KEYS, optionKeys, snapshotOptions } from '../../internal/options-snapshot.js';
import { repoStateOf } from '../../internal/repo-state.js';
import { outputLine, parseRecords } from '../../parsers/index.js';
import { branchCurrent } from '../branch.js';
import { commit } from '../commit.js';

/** The keys of commit()'s options, read once before commitEx awaits. */
const COMMIT_OPTION_KEYS = [
  ...optionKeys<CommitOpts>({
    message: true,
    allowEmpty: true,
    amend: true,
    all: true,
    author: true,
    date: true,
    noVerify: true,
    gpgSign: true,
    noGpgSign: true,
    quiet: true,
    verbose: true,
    file: true,
    reuseMessage: true,
    fixup: true,
    squash: true,
    resetAuthor: true,
    trailer: true,
    signoff: true,
    cleanup: true,
    paths: true,
    include: true,
    only: true,
    noPostRewrite: true,
    untrackedFiles: true,
    pathspecFromFile: true,
    pathspecFileNul: true,
    allowEmptyMessage: true,
  }),
  ...EXEC_OPTION_KEYS,
  ...optionKeys<PathspecStdinOpts>({ stdin: true }),
];

/**
 * Create a commit and read it back
 *
 * Runs `git commit`, then `git rev-parse HEAD HEAD^@` (the commit and its parents),
 * `git symbolic-ref` (the branch), `git diff-tree --numstat` (the counts) and `git log -1 --encoding=UTF-8 --format=%s <hash>`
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
  opts?: CommitOpts & PathspecStdinOpts & ExecOpts & CommitLiterals<Author, CommitDate, Fixup>,
): Promise<CommitResult>;
export async function commitEx(
  repo: WorktreeRepo,
  options?: CommitOpts & PathspecStdinOpts & ExecOpts,
): Promise<CommitResult> {
  const { runner: repoRunner, context } = repoStateOf(repo, 'worktree');
  // Read once, before the first await: commit() and every later process get the same values.
  const opts = snapshotOptions(options, COMMIT_OPTION_KEYS);
  const runner = repoRunner.forCall(opts?.env);
  const env = opts?.env;
  const signal = opts?.signal;
  await commit(repo, opts);

  // HEAD^@ lists the parents (none for a root commit), in order.
  const [hash = '', firstParent] = (
    await runner.runOrThrow(context, ['rev-parse', 'HEAD', 'HEAD^@'], { signal })
  ).stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const branch = await branchCurrent(repo, { signal, env });

  const stats = await runner.runOrThrow(
    context,
    // Against the first parent: a merge counts what it brought into the branch, and Git prints no
    // diff for a merge given alone. --diff-merges=first-parent would need Git 2.31.
    firstParent === undefined
      ? ['diff-tree', '--root', '--no-commit-id', '--numstat', '-r', '-z', '-M', hash]
      : ['diff-tree', '--numstat', '-r', '-z', '-M', firstParent, hash],
    { signal },
  );
  let filesChanged = 0;
  let insertions = 0;
  let deletions = 0;
  const records = parseRecords(stats.stdout);
  // biome-ignore lint/style/useForOf: rename records consume two additional paths
  for (let i = 0; i < records.length; i++) {
    const record = records[i]!;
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
