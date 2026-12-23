---
"type-git": patch
---

`clone`, `fetch`, `cherryPick`, `revert`, `branchCreate`, `lfsLsFiles`, `init` and `openRepo` (with `openBareRepo` and `openAnyRepo`) read their options once, copying array and `Date` values too and keeping options inherited from a prototype (such as getters of a class instance). Before, they validated the options and read them again after an `await`, so a caller that changed the options object (or one of its arrays) before the returned promise settled could:

- pass an unchecked value to Git, such as `mainline: 0`, a negative `depth` or a `serverOption` with a line feed;
- change the kind of repository that `clone` or `init` returned;
- make `branchCreate` run `--set-upstream-to` without its checks;
- turn off the `untrusted` checks of `openRepo` after the call.
