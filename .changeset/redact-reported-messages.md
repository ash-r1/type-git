---
"type-git": patch
---

The message and `context.stderr` (and `context.firstProbe.stderr`) of a `GitError`, the `stderr`
of audit `end` events and the lines passed to `onTrace` replace URL user information and
`http.extraHeader` values with `***`, as the reported argv does. `stdout` and the results of
`raw()` and other commands are unchanged.
