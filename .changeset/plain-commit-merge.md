---
"type-git": minor
---

`commit()` and `merge()` run Git once and return what it printed (`{ raw }`, standard output), instead of running more commands to put a result together. `commitExtended()` and `mergeExtended()` keep the former results: `commitExtended()` reads the new commit back (hash, branch, subject, files changed, insertions, deletions), and `mergeExtended()` returns `success`, the new `hash`, `fastForward` and, when the merge stops on conflicts, the conflicted paths instead of throwing. `mergeExtended()` now tells a fast-forward by whether HEAD moved to the merged commit, so `quiet: true` and a file named `Fast-forward` in the output no longer give the wrong answer.

A merge that stops on conflicts makes `merge()` throw `GitError` with category `conflict`; a failed command whose stdout says `Automatic merge failed; fix conflicts` (the `resolve` and `octopus` strategies print no `CONFLICT` line) is now classified `conflict` too. `mergeExtended()` returns `{ success: false, conflicts }` only for such a conflict: a merge Git refuses to start because the index already holds unresolved entries throws, and the merged commit is read before the merge, so `HEAD@{1}` or `ORIG_HEAD` gives the right `fastForward`. `merge(repo, { continue: true })` runs only `git -c core.editor=: merge --continue`: with `commit.cleanup` set to `whitespace` or `verbatim` the prepared message keeps its comment lines (`mergeExtended()` still commits it with `strip`).

`branchCreate()` no longer takes `setUpstreamTo`, which ran `git branch --set-upstream-to` as a second command; call the new `branchSetUpstream(repo, branch, upstream)` after it. Passing `setUpstreamTo` is refused with `GitArgumentError`.
