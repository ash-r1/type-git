---
'type-git': patch
---

Behavior change: when Git prints no `fatal:` or `error:` line, the `GitError` message skips the ref
lines a fetch prints first (`From <url>`, ` * [new branch] ... -> ...`, `   1a2b..3c4d  main ->
...`). So a `pull()` that fetched and then could not merge says why ("There is no tracking
information for the current branch."), a `pull()` that merged into a conflict gives Git's
`CONFLICT (...)` line from stdout (as `stashPop()` does), and a `fetch()` that refused a
non-fast-forward update gives the `! [rejected] ... (non-fast-forward)` line, instead of
"From <url>". The notes a fetch may print after its ref lines (a dangling `origin/HEAD`, `git gc --auto`
starting) are skipped as well. With `localizedMessages: true` Git translates `From`, so the
message there stays as before.
