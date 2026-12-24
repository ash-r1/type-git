/** Recognition of Git's lock-file conflict messages, for `GitError.isLockConflict()`. */

/**
 * Whether one of Git's own `fatal:` / `error:` lines says that a lock file it needs already
 * exists. Git 2.56.1 words these through lockfile.c's `unable_to_lock_message` (index, refs,
 * packed-refs, shallow and the other files locked through it):
 * `Unable to create '<path>.lock': File exists.`, also after a prefix such as
 * `cannot lock ref '<ref>': `; through config.c: `could not lock config file <file>: File exists`;
 * through sequencer.c: `could not lock '<file>': File exists`; and through the reftable
 * backend: `cannot lock references`. Git for Windows reports a lock file that is still being
 * deleted with the same `File exists`. config.c's section rename and removal print
 * `could not lock config file <file>` without the reason, which a permission failure prints
 * too, so that line stays unclassified. Lines a remote sends (`remote: error: ...`) do not
 * count: that lock is in the remote repository. A line may also follow a progress update
 * that ends with a bare `\r` (`Rebasing (3/4)\r`), so `\r` ends a line too.
 */
export function hasLockConflict(stderr: string): boolean {
  for (const line of stderr.split(/\r\n|\r|\n/)) {
    if (!(line.startsWith('fatal: ') || line.startsWith('error: '))) {
      continue;
    }
    if (line.includes("Unable to create '") && line.endsWith(".lock': File exists.")) {
      return true;
    }
    if (
      (line.startsWith('error: could not lock config file ') ||
        line.startsWith("error: could not lock '")) &&
      line.endsWith(': File exists')
    ) {
      return true;
    }
    if (line.endsWith(': cannot lock references')) {
      return true;
    }
  }
  return false;
}
