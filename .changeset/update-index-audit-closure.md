---
'type-git': patch
---

`command(repo, 'update-index', ...)` now checks `--cacheinfo` as Git reads it: one
`<mode>,<object>,<path>` word, or else three words (a mode, an object ID and a path, the last two
written as operands, which Git reads raw, so they may start with a dash), and refuses the entry
paths that Git refuses whatever the settings (empty, `.`, `..` and `.git` components, and
`.gitmodules` for a symbolic link); a malformed form is refused before Git runs. `--help-all` and
the completion helpers are accepted, and `-h` after other words exits at its position as in Git,
so later checks no longer refuse it. The `update-index` audit against Git 2.56.1 classifies every
refusal site of `builtin/update-index.c`, and a native corpus of 1,030 outcomes confirms the
strict grammar; paths, index entries, stdin input and the NTFS and HFS path checks are left to
Git.
