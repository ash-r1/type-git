---
'type-git': patch
---

`openRepo`, `openBareRepo` and `openAnyRepo` take a `signal` option. It applies only while the
repository is opened: every Git process the open starts gets it, and an aborted signal stops the
open with `GitError` kind `Aborted` (before any process starts when it is already aborted). The
handle does not keep it, unlike `env`; pass `signal` to each later call to stop that call.
