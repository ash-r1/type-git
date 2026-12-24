---
'type-git': patch
---

Documentation: the README and the documentation site now show the common add, commit, switch,
push, pull, stash and merge workflows (including merge and `stash pop` conflicts), the rules for
writing `type-git/strict` argument lists, that `GitArgumentError` does not extend `GitError`, and
the effect of `skipLibCheck` on type-check time. Stale statements are corrected: a credential
example used the removed `git.open()`, the `switch` JSDoc example used `git.switchBranch`, the
README named 0.8 as the current release line and said macOS was not in CI, and the installation
page asked for Deno 1.40.
