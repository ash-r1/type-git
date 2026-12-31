---
'type-git': patch
---

Behavior change: when Git prints no `fatal:` or `error:` line, the `GitError` message skips the ref
lines a fetch prints first (`From <url>`, ` * [new branch] ... -> ...`), so a `pull()` that fetched
and then could not merge (no upstream for the branch) says why ("There is no tracking information
for the current branch.", or "You asked to pull from the remote ...") instead of "From <url>".
