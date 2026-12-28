---
'type-git': patch
---

`worktreeAdd()` refuses `guessRemote: true` together with `branch` or `forceBranch`, at compile time and at runtime (`worktreeAdd.guessRemote-branch`). Git reads `--guess-remote` only for the branch it names after the path; with `-b` or `-B` it ignores the option and starts the new branch at HEAD instead of at the same-named remote-tracking branch, without an upstream. To start a named branch there, leave `guessRemote` out and pass the remote-tracking branch as `commitish`. `guessRemote: false` is still accepted with them.

A variable typed `boolean` for `guessRemote`, such as `{ guessRemote: flag, branch: 'x' }`, no longer compiles with `branch` or `forceBranch`, because the types cannot tell whether it turns the option on; narrow it first.
