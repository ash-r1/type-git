---
'type-git': patch
---

Add `remotes` to `fetch`: it names several remotes or remote groups and runs `git fetch --multiple`.
An empty list is refused (Git would fetch the default remote), and so are `remote`, `all`,
`refspec`, `atomic` and `filter` with it, in the types and at run time. The `remote` and `remotes`
documentation now says that a remote group is fetched like several remotes and that Git passes
only some options (not `depth`, for example) on to the fetch of each remote.
