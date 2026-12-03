---
"type-git": patch
---

Report an absolute path that does not exist (or, on Linux and macOS, is a file or has a file along it) passed to `git.open()`, `openBare()`, or `openRaw()` as `NonZeroExit` (`Not a git repository: <path> (cannot change to '<path>': <reason>)`, where `<reason>` is `No such file or directory` for a missing path and `Not a directory` for a file or a path with a file along it), the same as a relative path, instead of `SpawnFailed` with `spawn git ENOENT`, which looked like a missing Git binary. A start failure while the path is a usable directory (such as a missing Git binary) or for another reason (such as a permission error) is still `SpawnFailed`. The Bun adapter's `fs.exists()` now returns `true` for directories, as the Node and Deno adapters do; this also keeps `clone` cleanup on abort from deleting a destination directory that already existed.

Add `throwOnNonZero` to strict `command()` options. With `{ throwOnNonZero: true }`, a non-zero exit, abort, or native signal throws the same `GitError` as `raw()` for the executed argv; the default still returns the result.
