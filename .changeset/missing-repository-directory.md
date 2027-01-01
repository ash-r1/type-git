---
'type-git': patch
---

When a repository's directory was removed after its handle was made, the `GitError` (kind `SpawnFailed`) now says `The repository directory does not exist: <dir>` before the runtime's message. Node and Bun word that failure as if Git were missing (`spawn git ENOENT`). A directory replaced by a file is reported as `The repository directory is not a directory: <dir>` (Node said only `spawn ENOTDIR`).
