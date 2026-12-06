---
'type-git': patch
---

Align `git config` and its seven subcommands with Git 2.55.0 and close their audit scopes.

Behavior change: `repo.config.getRaw` with a key that Git cannot parse now throws a `GitArgumentError` instead of returning `undefined`. Callers that look up keys built from user input should validate them or catch the error.

- `repo.config` (`getRaw`, `setRaw`, `unsetRaw`, `set`, `add`, `unset`) and `git.config` refuse a key that Git's `git_config_parse_key` rejects (no section or variable name, characters other than ASCII alphanumerics and `-`, or a variable name that does not start with a letter). Git reports such a key with exit 1, the status of a missing key, so `getRaw('bad key')` used to return `undefined`; it now throws a `GitArgumentError`. `renameSection` refuses a new section name that Git rejects (empty, or characters other than alphanumerics and `-` before the first dot).
- Strict `config get`, `set` and `unset` and the legacy `config` actions check keys at run time; `--url` and `--get-urlmatch` check the URL with Git's `url_normalize` rules; `rename-section` checks the new section name; `set`, `--add`, `--replace-all` and the implicit set with `--type=int`, `bool`, `bool-or-int` or `color` check the value as Git's `normalize_value` converts it (including the C23 `0b` prefix of the recorded libc); `config set` and the legacy write actions refuse a multi-line `--comment`. `config get --type=color --default=<color> ""` stays accepted, as Git prints the default without parsing the empty name.
- Strict `config` and its subcommands accept the parse-options help words and the completion helpers as Git does.
- Restriction: Git's root parser drops a leading `--` before the legacy action options (`git config -- --get k` runs `--get`); strict `config` keeps `--` as the end of options and refuses a typed option after it.
- `config` and its seven subcommands are complete under docs/design/audit-completion.md, checked against independent Git 2.55.0 outcomes (scripts/config-closure-corpus.mjs).
