---
'type-git': patch
---

The strict `command()` types now check more literal arguments that the runtime already refuses:
the `git grep` pattern expression (an unmatched `(` or `)`, and `--and` or `--not` without a pattern
on each side) and empty words after the pattern, `--type=color` values of `config set` and the
implicit `config` form, and the scheme and host of `config get --url` and `config --get-urlmatch`
URLs. Nonliteral strings, and the escapes, port and path of a URL, are still checked at runtime.
