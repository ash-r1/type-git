---
"type-git": patch
---

The message, `context.stderr`, `context.workdir`, `context.gitDir` and `context.firstProbe.stderr`
of a `GitError`, the `stderr` of audit `end` events and the lines passed to `onTrace` replace URL
user information with `***`, and the rest of a line after an `extraHeader` mention. The message
taken from standard error skips GIT_TRACE lines. In the reported argv, every word after
`bisect run` and `for-each-repo` is replaced, as after `submodule foreach`. `stdout` and the
results of `raw()` and other commands are unchanged.
