---
'type-git': patch
---

Audit `cat-file` against Git 2.55.0. The strict `command()` now refuses, before Git starts, a batch format with an unknown or unclosed `%(...)` placeholder, a `--filter` that cat-file does not support (`tree:`, `sparse:oid=`, `combine:` or two `--filter` options), a type other than `commit`, `tree`, `blob` or `tag` in `<type> <object>` mode, an empty object name, an index name that can never exist (`:`, `:0:` or `:/text`, which cat-file reads as an index path rather than a commit search), and, with `--textconv` or `--filters` and no `--path`, an object name that cannot name a path (no `:` outside `@{...}` and `^{...}`). `-h` and `--help-all` now exit at their position as Git does, so options after them are no longer checked, and `--help-all` and the completion helpers are recognised.
