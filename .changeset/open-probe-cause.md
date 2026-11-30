---
"type-git": patch
---

`open` / `openRaw` / `openBare` keep the cause of a failed open. When both probes fail, the
`GitError` message ends with the first probe's `fatal:` line (for example
`detected dubious ownership`), and `context.firstProbe` holds that probe's `argv`, `exitCode`,
and `stderr`. Git commands on a bare repository opened by an absolute path now run with
`cwd: <gitDir>`, as worktree commands already ran in `<workdir>`, so an `ExecAdapter` always
receives `cwd` for an absolute repository path. As with worktrees, relative path arguments of
such a bare repository (for example `repo.raw(['archive', '-o', 'out.tar', 'HEAD'])`) now resolve
inside the repository instead of the host process's current directory. A relative repository path
no longer gets `cwd`, which fixes opening a repository by a relative path (Git was pointed at
`<path>/<path>`). A relative
`gitBinary` path (for example `./tools/git`) is now anchored to the host process's current
directory when Git runs with a repository `cwd`, instead of being looked up inside the repository,
and relative or empty `PATH` entries (from `pathPrefix`, `env`, a per-call override, or the
inherited environment) are anchored the same way.
