---
"type-git": patch
---

`open` / `openRaw` / `openBare` keep the cause of a failed open. When both probes fail, the
`GitError` message ends with the first probe's `fatal:` line (for example
`detected dubious ownership`), and `context.firstProbe` holds that probe's `argv`, `exitCode`,
and `stderr`. Git now also runs in the repository directory for bare repositories, so an
`ExecAdapter` always receives `cwd` for an absolute repository path. A relative repository path
no longer gets `cwd`, which fixes opening a repository by a relative path (Git was pointed at
`<path>/<path>`).
