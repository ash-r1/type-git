---
'type-git': patch
---

`openRepo()`, `openBareRepo()` and `openAnyRepo()` with `untrusted: true` are stricter about the
environment and the submodules they check. They refuse an environment (set on the context or
the open options, or inherited) that sets a variable `git rev-parse --local-env-vars` lists, such
as `GIT_DIR`, `GIT_INDEX_FILE` or `GIT_NO_REPLACE_OBJECTS`, other than `GIT_CONFIG_PARAMETERS`,
`GIT_CONFIG_COUNT` and `GIT_PREFIX`; refuse a worktree path that is not valid UTF-8; and refuse
a submodule directory whose `.git` entry leads to the Git directory of the repository that
contains it.
