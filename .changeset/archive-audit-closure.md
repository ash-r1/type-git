---
'type-git': patch
---

Check `archive` against Git 2.55.0 and close its audit. The strict API now refuses, at runtime and for literal types, what Git refuses from argv alone: an empty tree-ish or path, an empty `--add-file`, an `--add-virtual-file` value without `<path>:` (an unquoted path must be nonempty; quoted paths are checked at runtime only), and a compression level such as `-9` when the format can only be tar (`--format=tar`, no `--format` and no `-o`, or an `-o` name ending in `.tar` or with no `.` after its first character, such as `out` or `dir/out`). `-4294967295`, which Git stores as the unset level, is accepted. It also refuses `--remote` with `--no-exec`, which makes Git crash, and, at runtime, `--remote` with a help word, which makes the server's archiver die. Internal help, `--help-all` and the completion helpers now exit at their position.
