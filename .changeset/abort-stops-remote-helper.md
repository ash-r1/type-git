---
"type-git": patch
---

An aborted command no longer leaves Git's remote helper running. Git does not stop `git remote-http` when it is signalled, so after an aborted `clone`, `fetch` or `push` the helper kept its connection open, without a deadline when the server did not answer. On Linux, macOS and the other POSIX systems, the Node, Bun and Deno adapters now send the abort signal also to Git's descendants that are still in Git's process group, as a terminal's Ctrl-C does; the streaming handle's `kill()` and dispose do the same. A descendant that left the group (a daemon such as a `git maintenance` or ssh ControlPersist process) is left running, and Git is started as before, so Ctrl-C and terminal prompts are unchanged. The Deno adapter does this only with an unscoped `--allow-run`, and otherwise signals only Git as before. Windows is unchanged: only Git is stopped there.
