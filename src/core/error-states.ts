/**
 * Recognition of the Git messages behind `GitError.isUnresolvedConflict()`,
 * `GitError.wouldOverwriteLocalChanges()` and `GitError.isNotRepository()`.
 *
 * Each check reads only Git's own lines of `stderr` (a remote's `remote: ...` lines and `hint:`
 * lines do not count), in the English wording that Git 2.30 to 2.98 use. A line may follow a
 * progress update that ends with a bare `\r`, so `\r` ends a line too.
 */

const LINE_BREAK = /\r\n|\r|\n/;

function someLine(stderr: string, patterns: readonly RegExp[]): boolean {
  for (const line of stderr.split(LINE_BREAK)) {
    if (patterns.some((pattern) => pattern.test(line))) {
      return true;
    }
  }
  return false;
}

/**
 * advice.c `error_resolve_conflict()` (`Committing`, `Merging`, `Pulling`, `Cherry-picking`,
 * `Reverting` and, from Git 2.42, `Rebasing`; Git before 2.42 words any other command as
 * `It is not possible to <cmd> because ...`), its `die_resolve_conflict()` follow-up, and
 * checkout.c's refusal to switch branches.
 */
const UNRESOLVED_CONFLICT: readonly RegExp[] = [
  /^error: (?:Committing|Merging|Pulling|Cherry-picking|Reverting|Rebasing) is not possible because you have unmerged files\.$/,
  /^error: It is not possible to \S+ because you have unmerged files\.$/,
  /^fatal: Exiting because of an unresolved conflict\.$/,
  /^error: you need to resolve your current index first$/,
];

/** Whether Git refused because the index still holds unmerged paths. */
export function hasUnresolvedConflict(stderr: string): boolean {
  return someLine(stderr, UNRESOLVED_CONFLICT);
}

/**
 * unpack-trees.c (the porcelain messages that name the command, and the plain ones that name an
 * entry), merge.c / merge-ort-wrappers.c before a merge strategy runs (a staged change in the
 * way), and sequencer.c.
 */
const LOCAL_CHANGES: readonly RegExp[] = [
  /^error: Your local changes to the following files would be overwritten by .+:$/,
  // merge-ort-wrappers.c of Git 2.34 to 2.37 prints merge's own check without `error: `.
  /^Your local changes to the following files would be overwritten by merge:$/,
  /^error: The following untracked working tree files would be (?:overwritten|removed) by .+:$/,
  /^error: Updating the following directories would lose untracked files in them:$/,
  /^error: Updating '.*' would lose untracked files in it$/,
  /^error: Entry '.*' (?:not uptodate|would be overwritten by merge)\. Cannot merge\.$/,
  /^error: Untracked working tree file '.*' would be (?:overwritten|removed) by merge\.$/,
  /^error: your local changes would be overwritten by .+\.$/,
];

/** Whether Git refused because the command would overwrite or remove local changes. */
export function hasLocalChangesRefusal(stderr: string): boolean {
  return someLine(stderr, LOCAL_CHANGES);
}

/**
 * setup.c: discovery that finds no repository (`(or any of the parent directories): .git`, or
 * `(or any parent up to mount point <dir>)` at a file system boundary), a `GIT_DIR` that is not
 * a repository (`not a git repository: '<dir>'`; Git 2.55 and earlier also word a `.git` file
 * that points to none this way, with `(null)` for the directory in 2.54 and 2.55).
 */
const NOT_REPOSITORY: readonly RegExp[] = [
  /^fatal: not a git repository \(or any of the parent directories\): /,
  /^fatal: not a git repository \(or any parent up to mount point .*\)$/,
  /^fatal: not a git repository: /,
];

/** Whether Git found no repository to run in. */
export function hasNotRepository(stderr: string): boolean {
  return someLine(stderr, NOT_REPOSITORY);
}
