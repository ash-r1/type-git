---
'type-git': patch
---

Check `format-patch` against Git 2.55.0 and close its audit. The strict API now refuses, at runtime and for literal types, a final `--from` value that is not an ident line (it needs a `<` with a `>` after it, so `--from=` and `--from=name` are refused), which Git refuses before reading any revision. Template literal types whose text is not fixed are left to the runtime check. The checks Git runs between its option pass and the revision parser (`--from`, `--cover-from-description`, `-n` or `--subject-prefix`/`--rfc` with `-k`) now also refuse when the remaining words end in `--git-completion-helper`, where they were accepted before.
