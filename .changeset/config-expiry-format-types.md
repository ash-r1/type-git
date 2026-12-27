---
'type-git': patch
---

The strict `command()` types now check literal values the runtime already refuses: config keys
(`config get`, `config set`, `config unset` and the implicit `config` forms), section names of
`config rename-section`, values given with `--type=bool`, `--type=bool-or-int` or `--type=int`,
`--comment` text, `--expire` dates of `worktree prune` and `worktree list`, and the `--format`
strings that `branch`, `tag`, `for-each-ref` and `refs list` parse as ref-filter formats (unknown
atoms, `%(rest)` and an unclosed `%(`). Nonliteral strings are still checked at runtime.
