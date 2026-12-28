---
'type-git': patch
---

`submoduleSetBranch()` refuses `default: true` with a non-empty branch, at compile time for a literal branch and at runtime otherwise. It used to drop the branch and run `--default`, which removes the branch setting the call asked to write; Git refuses `--default` with `--branch`. Pass an empty branch with `default: true`. The option type is stricter: with a non-empty literal branch, `default` accepts only `false` or `undefined`, so a `boolean` variable there no longer compiles. An empty branch without `default: true` is refused at runtime only, before running Git, which refuses an empty `--branch`.
