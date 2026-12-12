---
'type-git': patch
---

An argument that contains a NUL character now throws `GitArgumentError` before any process starts, for the convenience methods and `raw()`. A process argument cannot hold NUL, so Node, Bun and Deno refused to start Git and the call used to throw a `GitError` with kind `SpawnFailed`, the kind that also reports a missing Git binary; a custom adapter that passed the word on would have cut it at the NUL. No audit events are emitted for such a call, and the refusal comes before an already-aborted signal is reported. This covers config keys whose subsection holds NUL (`repo.config.getRaw('a.b\0c.d')`), which the key check lets through because Git's subsection rules refuse only a newline, as well as config values, paths and revisions. The strict `command()` already refused NUL in its own arguments; the runner check now also covers the words it adds itself, such as the repository path.
