---
"type-git": patch
---

Add the merge-base modes to `type-git/plumbing`. `mergeBase` returns the best common ancestor of two or more commits, or all of them with `all` (`--all`). `mergeBaseOctopus` (`--octopus`), `mergeBaseIndependent` (`--independent`) and `mergeBaseForkPoint` (`--fork-point`) cover the other modes. The list modes return an empty array when there is no answer, and `mergeBaseForkPoint` returns `undefined` when Git finds no fork point.
