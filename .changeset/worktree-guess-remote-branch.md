---
'type-git': patch
---

`worktreeAdd()` refuses `guessRemote: true` together with `branch` or `forceBranch`, at compile time and at runtime (`worktreeAdd.guessRemote-branch`). Git reads `--guess-remote` only for the branch it names after the path; with `-b` or `-B` it ignored the option and started the new branch at HEAD instead of at the same-named remote-tracking branch, without an upstream. Pass the remote-tracking branch as `commitish` to start a named branch there. `guessRemote: false` is still accepted with them.
