---
"type-git": patch
---

Report an absolute path that does not exist (or, on Linux and macOS, is a file) passed to `git.open()`, `openBare()`, or `openRaw()` as `NonZeroExit` (`Not a git repository: <path> (cannot change to '<path>': No such file or directory)`), the same as a relative path, instead of `SpawnFailed` with `spawn git ENOENT`, which looked like a missing Git binary. A start failure while the path exists, such as a missing Git binary, is still `SpawnFailed`. The Bun adapter's `fs.exists()` now returns `true` for directories, as the Node and Deno adapters do; this also keeps `clone` cleanup on abort from deleting a destination directory that already existed.

Add `throwOnNonZero` to strict `command()` options. With `{ throwOnNonZero: true }`, a non-zero exit, abort, or native signal throws the same `GitError` as `raw()` for the executed argv; the default still returns the result.
