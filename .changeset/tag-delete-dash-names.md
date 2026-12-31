---
'type-git': patch
---

Behavior change: `tagDelete()` runs `git tag -d -- <name>...`, so a tag whose name starts with `-` (one fetched, or made by `update-ref` or an older Git) can be deleted, as `git tag -d -- -x` deletes it; before, such a name was refused. A name that cannot name a tag (such as `''` or `'a b'`) is no longer refused before Git runs: Git reports it as not found and still deletes the other names, and the call throws a `GitError` after the deletions, as for a missing tag.
