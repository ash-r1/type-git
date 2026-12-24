---
"type-git": patch
---

Strict `command()` now accepts parse-options' internal `--help-all` in `add`, `rm`, `mv`, `clean`,
`commit`, `status`, `checkout`, `switch`, `restore`, `reset`, `merge`, `rebase` and `stash` with its
subcommands. Git prints the full usage for it at its position, also as the first word, and ignores
the words after it, as it does for `-h`; these scopes refused it as an unknown option.
