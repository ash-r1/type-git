---
"type-git": patch
---

Document how type-git behaves when it runs inside a Git hook, `git rebase --exec` or
`git filter-branch`: which repository variables Git sets there, that the default environment
allowlist keeps them out, and how to pass the hook's `GIT_INDEX_FILE` when a `pre-commit` hook needs
the index being committed.
