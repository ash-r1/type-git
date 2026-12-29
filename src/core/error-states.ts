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
  /^error: your local changes would be overwritten by .+\.$/,
];

/**
 * The per-entry forms quote the path as it is, so a path with a line feed spreads the message
 * over several lines. Each form is a line that begins with the opening text and a later line that
 * ends with the closing text; the two are found separately so that the check stays linear in the
 * size of `stderr`.
 */
const LOCAL_CHANGES_ENTRY: readonly (readonly [opening: RegExp, closing: RegExp])[] = [
  [/^error: Updating '/m, /' would lose untracked files in it$/m],
  [/^error: Entry '/m, /' (?:not uptodate|would be overwritten by merge)\. Cannot merge\.$/m],
  [/^error: Untracked working tree file '/m, /' would be (?:overwritten|removed) by merge\.$/m],
];

/** Whether Git refused because the command would overwrite or remove local changes. */
export function hasLocalChangesRefusal(stderr: string): boolean {
  if (someLine(stderr, LOCAL_CHANGES)) {
    return true;
  }
  return LOCAL_CHANGES_ENTRY.some(([opening, closing]) => {
    const found = opening.exec(stderr);
    if (found === null) {
      return false;
    }
    // The first opening line is the best start: look for a closing text after it.
    const after = new RegExp(closing.source, 'gm');
    after.lastIndex = found.index + found[0].length;
    return after.test(stderr);
  });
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
