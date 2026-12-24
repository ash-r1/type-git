/**
 * Leading `git -c` options for `merge --continue` and `rebase --continue`.
 *
 * Both commit through an editor for the prepared message, and a library call has no terminal
 * for one. `core.editor=:` makes Git skip the editor and commit the message as prepared, and
 * `commit.cleanup=strip` makes the result the same whatever cleanup mode is configured: Git's
 * template and conflict comments are removed, as when the message is saved unchanged with the
 * default cleanup. Lines of the message that start with the comment character are removed too.
 *
 * Only a `GIT_EDITOR` passed in the environment still runs; `core.editor`, `VISUAL` and
 * `EDITOR` are not used.
 */
export const CONTINUE_WITHOUT_EDITOR: readonly string[] = [
  '-c',
  'core.editor=:',
  '-c',
  'commit.cleanup=strip',
];
