---
"type-git": patch
---

`submoduleSetBranch()` refuses `default: true` with a non-empty branch, at compile time for a literal branch and at runtime otherwise. It used to drop the branch and run `--default`, which removes the branch setting the call asked to write; Git refuses `--default` with `--branch`. Pass an empty branch with `default: true`.
