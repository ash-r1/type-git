---
'type-git': patch
---

`command(repo, 'update-index', ...)` now checks `--cacheinfo` as Git reads it: one
`<mode>,<object>,<path>` word, or else three words (a mode, an object ID and a path, the last two
written as operands); a malformed form is refused before Git runs. `--help-all` and the
completion helpers are accepted, and `-h` after other words exits at its position as in Git, so
later checks no longer refuse it. The `update-index` audit against Git 2.56.1 classifies every
refusal site of `builtin/update-index.c`, and a native corpus of 1,004 outcomes confirms the
strict grammar; paths, index entries, stdin input and the `--cacheinfo` path check are left to
Git.
