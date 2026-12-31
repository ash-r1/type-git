/** The refusal checks of `GitError` against the messages of Git 2.25 to 2.98. */

import { describe, expect, it } from 'vitest';
import { detectErrorCategory } from '../parsers/index.js';
import { localChangesMessage } from './error-states.js';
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
    "fatal: ambiguous argument 'nosuch': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'\n",
    "fatal: bad revision 'nosuch'\n",
    'fatal: bad object 1234567890abcdef1234567890abcdef12345678\n',
    "fatal: invalid object name 'nosuch'.\n",
    // Git before 2.43 starts some messages with a capital letter and ends them with a period.
    "fatal: Invalid object name 'nosuch'.\n",
    'fatal: invalid reference: nosuch\n',
    "fatal: 'nosuch' is not a commit and a branch 'new' cannot be created from it\n",
    'fatal: reference is not a tree: 1234567890abcdef1234567890abcdef12345678\n',
    'merge: nosuch - not something we can merge\n',
    "fatal: invalid upstream 'nosuch'\n",
    "fatal: Does not point to a valid commit 'nosuch'\n",
    "fatal: Could not parse object '1234567890abcdef1234567890abcdef12345678'.\n",
    "fatal: not a valid object name: 'nosuch'\n",
    "fatal: Not a valid object name: 'nosuch'.\n",
    "fatal: not a valid branch point: '1234567890abcdef1234567890abcdef12345678'\n",
    "error: branch 'nosuch' not found\n",
    "error: branch 'nosuch' not found.\n",
    "fatal: no branch named 'nosuch'\n",
    'error: refname refs/heads/nosuch not found\nfatal: Branch rename failed\n',
    "fatal: the requested upstream branch 'origin/nosuch' does not exist\nhint: \n",
    "error: the requested upstream branch 'origin/nosuch' does not exist\nhint: \n",
    'fatal: Not a valid object name nosuch\n',
    'fatal: Not a valid commit name 1234567890abcdef1234567890abcdef12345678\n',
    "fatal: cannot update ref 'refs/tags/t': trying to write ref 'refs/tags/t' with nonexistent object 1234567890abcdef1234567890abcdef12345678\n",
    "fatal: Failed to resolve 'nosuch' as a valid ref.\n",
    "fatal: Failed to resolve 'nosuch' as a valid revision.\n",
    "fatal: could not resolve 'nosuch'\n",
    'fatal: could not resolve nosuch\n',
    'error: stash@{5} is not a valid reference\n',
    "fatal: log for 'HEAD' only has 2 entries\n",
    "fatal: Log for 'HEAD' only has 2 entries.\n",
    "fatal: couldn't find remote ref nosuch\n",
    "error: src refspec nosuch does not match any\nerror: failed to push some refs to '../o.git'\n",
    "error: unable to delete 'nosuch': remote ref does not exist\nerror: failed to push some refs to '../o.git'\n",
    "Fetching origin\rfatal: couldn't find remote ref nosuch\r\n",
  ])('isRevisionNotFound() recognizes %j', (stderr) => {
    const e = error(stderr);
    expect(e.isRevisionNotFound()).toBe(true);
    expect(e.isNotRepository()).toBe(false);
  });

  it.each([
    "fatal: path 'nofile' does not exist in 'HEAD'\n",
    "fatal: bad revision 'HEAD:nofile'\n",
    "error: pathspec 'nofile' did not match any file(s) known to git\n",
    "fatal: pathspec 'nofile' did not match any files\n",
    "fatal: 'nosuchremote' does not appear to be a git repository\n",
    "fatal: ambiguous argument 'f': both revision and filename\n",
    "fatal: no upstream configured for branch 'main'\n",
    "fatal: branch 'nosuch' has no upstream information\n",
    'fatal: Needed a single revision\n',
    'No stash entries found.\n',
    'fatal: unable to read tree (1234567890abcdef1234567890abcdef12345678)\n',
    // An object that a ref names but that is gone, or that is damaged.
    'fatal: bad object HEAD\n',
    "error: object file .git/objects/12/34567890abcdef1234567890abcdef12345678 is empty\nfatal: not a valid branch point: '1234567890abcdef1234567890abcdef12345678'\n",
    "error: header for 1234567890abcdef1234567890abcdef12345678 too long, exceeds 32 bytes\nfatal: Could not parse object '1234567890abcdef1234567890abcdef12345678'.\n",
    'error: unable to unpack 1234567890abcdef1234567890abcdef12345678 header\nfatal: Not a valid object name 1234567890abcdef1234567890abcdef12345678\n',
    // Not Git's own line, and translated.
    "remote: fatal: bad revision 'nosuch'\n",
    "hint: error: branch 'nosuch' not found\n",
    "fatal: 引数 'nosuch' が曖昧です: 作業ツリーにないリビジョンまたはパスです。\n",
    '',
  ])('isRevisionNotFound() recognizes none of %j', (stderr) => {
    expect(error(stderr).isRevisionNotFound()).toBe(false);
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
    expect(e.isRevisionNotFound()).toBe(false);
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
    expect(
      e.isUnresolvedConflict() ||
        e.wouldOverwriteLocalChanges() ||
        e.isNotRepository() ||
        e.isRevisionNotFound(),
    ).toBe(false);
  });
  it.each([
    'error: Committing is not possible because you have unmerged files.\n',
    'error: It is not possible to rebase because you have unmerged files.\n',
    'fatal: Exiting because of an unresolved conflict.\r\n',
  ])('classifies %j as conflict', (stderr) => {
    expect(detectErrorCategory(stderr)).toBe('conflict');
  });

  it('lists the refused paths as Git does', () => {
    const lines = (text: string): string[] => text.split('\n');
    expect(
      localChangesMessage(
        lines(
          'error: Your local changes to the following files would be overwritten by merge:\n\ta\n\tb c\nPlease commit your changes or stash them before you merge.\nerror: The following untracked working tree files would be overwritten by merge:\n\tn\nAborting',
        ),
      ),
    ).toBe(
      'Your local changes to the following files would be overwritten by merge:\n\ta\n\tb c\nThe following untracked working tree files would be overwritten by merge:\n\tn',
    );
    // merge-ort-wrappers.c of Git 2.34 to 2.37, without `error: `.
    expect(
      localChangesMessage(
        lines('Your local changes to the following files would be overwritten by merge:\n  a b'),
      ),
    ).toBe('Your local changes to the following files would be overwritten by merge:\n  a b');
    expect(
      localChangesMessage(lines("error: Entry 'a' not uptodate. Cannot merge.\nfatal: x")),
    ).toBe("Entry 'a' not uptodate. Cannot merge.");
    // A path with a line feed continues on a line of its own; Git's advice ends the list.
    expect(
      localChangesMessage(
        lines(
          'error: Your local changes to the following files would be overwritten by checkout:\n\tnl\nname\n\tz\n\nAborting',
        ),
      ),
    ).toBe(
      'Your local changes to the following files would be overwritten by checkout:\n\tnl\nname\n\tz',
    );
    expect(
      localChangesMessage(
        lines(
          "error: Entry 'h' would be overwritten by merge. Cannot merge.\nerror: Entry 'h' would be overwritten by merge. Cannot merge.",
        ),
      ),
    ).toBe("Entry 'h' would be overwritten by merge. Cannot merge.");
    // The sequencer's form lists no paths, and a header without paths is left to the caller.
    expect(
      localChangesMessage(lines('error: your local changes would be overwritten by cherry-pick.')),
    ).toBeUndefined();
    expect(
      localChangesMessage(
        lines('error: Your local changes to the following files would be overwritten by merge:'),
      ),
    ).toBeUndefined();
  });

  it('lists twenty paths and counts the rest', () => {
    const paths = Array.from({ length: 23 }, (_, i) => `\tp${i}`);
    expect(
      localChangesMessage([
        'error: Your local changes to the following files would be overwritten by checkout:',
        ...paths,
        'Please commit your changes or stash them before you switch branches.',
      ]),
    ).toBe(
      [
        'Your local changes to the following files would be overwritten by checkout:',
        ...paths.slice(0, 20),
        '... and 3 more lines',
      ].join('\n'),
    );
    const entries = Array.from(
      { length: 21 },
      (_, i) => `error: Entry 'e${i}' not uptodate. Cannot merge.`,
    );
    expect(localChangesMessage(entries)?.split('\n').at(-1)).toBe('... and 1 more line');
  });
});
