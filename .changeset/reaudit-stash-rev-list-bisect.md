---
'type-git': patch
---

Re-audit `stash` and its subcommands, `rev-list` and the bisect subcommands against Git 2.56.1.
`rev-list --missing-only` is typed: it requires `--missing=print` or `--missing=print-info`, it
cannot be combined with `--count` or `--disk-usage`, and a detached option value spelled
`--missing-only` (which Git's raw pre-scan reads as the option) is refused. `bisect start` types
`--reset-when-found[=original|found]` and refuses it with `--no-checkout`; `bisect run` refuses a
leading `--reset-when-found=<where>` with another value, and a leading `--reset-when-found` with no
command after it. The stash changes of Git 2.56 only change exit statuses (a failed named
subcommand exits 128 and 1 means only an apply conflict, while the implicit push without a
subcommand word still exits 1 on failure; `-h` exits 0), so its argv rules are unchanged.
