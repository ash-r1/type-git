---
'type-git': patch
---

`mergeBaseForkPoint()` (`type-git/plumbing`) runs one Git process and returns Git's answer as it
is (behavior change). Git's `--fork-point` also answers "none" when it cannot read `commit` or a
commit in its walk, so `undefined` no longer tells "no fork point" from a damaged repository. The
new `mergeBaseForkPointEx()` keeps the earlier behavior: it asks `git merge-base <ref> <commit>`
when Git finds no fork point, and throws for history it cannot read.
