---
'type-git': patch
---

Check the `sparse-checkout` subcommands `list`, `init`, `set`, `add`, `reapply`, `clean`, `disable` and `check-rules` against Git 2.55.0 and close their audits. The strict API now refuses, at runtime and for literal types, a `set` pattern word containing any of `*?[]` when `--cone` is the last cone word and `--skip-checks` is not given, as Git does in every working directory; a word with a `..` component is left to Git, which normalizes it first when run from a subdirectory. Checks that depend on the working directory, the index or the configured mode (a leading `/` or `!`, `..`, tracked files, `add` in cone mode) stay with Git. `set --no-stdin`, `set --no-skip-checks` and `add --no-skip-checks` are refused only where Git reaches them, so internal help given earlier still exits, and `--help-all` and the completion helpers (as the sole word) are accepted as Git does.
