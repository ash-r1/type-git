---
'type-git': patch
---

Add a `progress` option to `clone`, `fetch`, `pull` and `push`, as `switch()` and `merge` have.
`true` passes `--progress` and `false` passes `--no-progress`; left out, `--progress` is still
passed when `onProgress` is given (or `onLfsProgress`, except for `fetch`), so existing calls
build the same arguments. Git 2.25, 2.30, 2.56 and 2.98 accept `--no-progress` for all four. It
turns off transfer progress only: updating files after a clone or a fast-forward pull is reported
either way, and Git LFS progress for `onLfsProgress` is asked for separately. The `quiet` JSDoc of
`clone`, `fetch` and `push` no longer says it suppresses progress: with `progress: true`, Git still
reports the remote's progress under `quiet` (and, for `push`, all of it).
