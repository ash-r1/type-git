---
'type-git': patch
---

A refusal to overwrite local changes now keeps the paths Git lists in `GitError.message`, as Git prints them (`Your local changes to the following files would be overwritten by merge:` followed by a tab and each path), for `switch`, `checkout`, `merge`, `pull`, `cherryPick`, `revert`, `rebase`, `stashPop`/`stashApply` and `reset` with `merge`. Before, the message held only the first line, and for `cherryPick` and `rebase` on some Git releases not even that (`cherry-pick failed`, `Could not detach HEAD`).

A step refused because the index still holds unmerged paths, such as `continue` before every conflict is resolved, now has `category` `'conflict'` instead of `'unknown'`, and its message names the refused step (`Committing is not possible because you have unmerged files.`) instead of `Exiting because of an unresolved conflict.`. `rebase()` with `continue`, which Git refuses on standard output, now reports `You must edit all merge conflicts and then mark them as resolved using git add` (before: `Git exited with code 1`), and `isUnresolvedConflict()` recognizes it.
