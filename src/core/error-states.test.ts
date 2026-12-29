/** The refusal checks of `GitError` against the messages of Git 2.30 to 2.98. */

import { describe, expect, it } from 'vitest';
import { GitError } from './types.js';

function error(stderr: string): GitError {
  return new GitError('NonZeroExit', 'failed', { stderr });
}

describe('GitError refusal checks', () => {
  it.each([
    'error: Committing is not possible because you have unmerged files.\nhint: Fix them up\nfatal: Exiting because of an unresolved conflict.\n',
    'error: Merging is not possible because you have unmerged files.\n',
    'error: Pulling is not possible because you have unmerged files.\n',
    'error: Cherry-picking is not possible because you have unmerged files.\nfatal: cherry-pick failed\n',
    'error: Reverting is not possible because you have unmerged files.\n',
    // Git 2.42 and later; earlier releases word rebase with the generic message.
    'error: Rebasing is not possible because you have unmerged files.\n',
    'error: It is not possible to rebase because you have unmerged files.\n',
    'fatal: Exiting because of an unresolved conflict.\r\n',
    'error: you need to resolve your current index first\nf: needs merge\n',
  ])('isUnresolvedConflict() recognizes %j', (stderr) => {
    expect(error(stderr).isUnresolvedConflict()).toBe(true);
    expect(error(stderr).wouldOverwriteLocalChanges()).toBe(false);
  });

  it.each([
    'error: Your local changes to the following files would be overwritten by checkout:\n\tf\nPlease commit your changes or stash them before you switch branches.\nAborting\n',
    'error: Your local changes to the following files would be overwritten by merge:\n  f\n',
    'error: The following untracked working tree files would be overwritten by merge:\n\tg\n',
    'error: The following untracked working tree files would be removed by checkout:\n\tg\n',
    'error: Updating the following directories would lose untracked files in them:\n\td\n',
    "error: Entry 'f' not uptodate. Cannot merge.\nfatal: Could not reset index file to revision 'side'.\n",
    "error: Entry 'f' would be overwritten by merge. Cannot merge.\n",
    "error: Updating 'd' would lose untracked files in it\n",
    // Git 2.34 to 2.37, for a staged change in the way of merge.
    'Your local changes to the following files would be overwritten by merge:\n  f\nPlease commit your changes or stash them before you merge.\nAborting\n',
    "error: Untracked working tree file 'g' would be overwritten by merge.\n",
    'error: your local changes would be overwritten by cherry-pick.\nhint: commit your changes or stash them to proceed.\n',
    // After a progress update that ends with a bare carriage return.
    'Updating files: 50%\rerror: Your local changes to the following files would be overwritten by checkout:\r\n\tf\r\n',
    // Git quotes a path with a line feed as it is (Git 2.56.1, `reset --merge`, `merge`).
    "error: Entry 'f\nx' not uptodate. Cannot merge.\nfatal: Could not reset index file to revision 'side'.\n",
    "error: Untracked working tree file 'u\ny' would be overwritten by merge.\n",
    "error: Updating 'd\ne' would lose untracked files in it\n",
  ])('wouldOverwriteLocalChanges() recognizes %j', (stderr) => {
    expect(error(stderr).wouldOverwriteLocalChanges()).toBe(true);
    expect(error(stderr).isUnresolvedConflict()).toBe(false);
  });

  it.each([
    'fatal: not a git repository (or any of the parent directories): .git\n',
    'fatal: not a git repository (or any parent up to mount point /mnt)\nStopping at filesystem boundary (GIT_DISCOVERY_ACROSS_FILESYSTEM not set).\n',
    "fatal: not a git repository: '/tmp/x'\n",
    // Git 2.53 and earlier word a `.git` file that points to no repository this way, and Git
    // 2.54 and 2.55 print `(null)` for the directory; Git 2.56 reports a gitfile error instead.
    'fatal: not a git repository: /repo/sub/../.git/modules/sub\n',
    'fatal: not a git repository: (null)\n',
  ])('isNotRepository() recognizes %j', (stderr) => {
    expect(error(stderr).isNotRepository()).toBe(true);
  });

  it.each([
    // A command that stops on its own conflict.
    'CONFLICT (content): Merge conflict in f\nAutomatic merge failed; fix conflicts and then commit the result.\n',
    'error: could not apply 1234567... side\n',
    // Refusals of any uncommitted change, and of an operation in progress.
    'error: cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.\n',
    'f: needs merge\n',
    'fatal: cannot switch branch while merging\n',
    // Git 2.56 and later for a `.git` file that points to no repository.
    'fatal: gitfile does not point to a valid repository: /repo/.git\n',
    // Not Git's own line.
    'remote: fatal: not a git repository (or any of the parent directories): .git\n',
    'hint: error: Merging is not possible because you have unmerged files.\n',
    'remote: error: Your local changes to the following files would be overwritten by checkout:\n',
    'remote: Your local changes to the following files would be overwritten by merge:\n',
    "remote: error: Entry 'f\nremote: x' not uptodate. Cannot merge.\n",
    // Translated messages (localizedMessages: true).
    'fatal: Git リポジトリではありません (またはどの親ディレクトリでもありません): .git\n',
    'fatal: kein Git-Repository (oder irgendeines der Elternverzeichnisse): .git\n',
    "fatal: detected dubious ownership in repository at '/repo'\n",
    '',
  ])('recognizes none of them in %j', (stderr) => {
    const e = error(stderr);
    expect(e.isUnresolvedConflict()).toBe(false);
    expect(e.wouldOverwriteLocalChanges()).toBe(false);
    expect(e.isNotRepository()).toBe(false);
  });

  it('reads many unfinished per-entry lines in linear time', { timeout: 2000 }, () => {
    // A quoted path that never closes, repeated: a backtracking match would take minutes.
    const stderr = "error: Entry 'unfinished\n".repeat(80_000);
    expect(error(stderr).wouldOverwriteLocalChanges()).toBe(false);
    expect(error(`${stderr}x' not uptodate. Cannot merge.\n`).wouldOverwriteLocalChanges()).toBe(
      true,
    );
  });

  it('needs stderr', () => {
    const e = new GitError('Aborted', 'aborted');
    expect(e.isUnresolvedConflict() || e.wouldOverwriteLocalChanges() || e.isNotRepository()).toBe(
      false,
    );
  });
});
