---
"type-git": patch
---

Repository config calls (`config.get`, `getAll`, `getRaw`, `list`, `set`, `add`, `unset`, `setRaw`, `unsetRaw`, `renameSection`, `removeSection`) can now select one configuration file: `location: 'local' | 'worktree' | 'global' | 'system'` or `file`, and, for reads, `blob` (`--blob`). Before, they always read the merged configuration and wrote `.git/config`. Giving more than one, an empty `file` or `blob`, or a blob to a write is refused before Git runs, as Git refuses it. A `file` or `blob` that Git cannot read throws instead of reading as an unset key, as does a source Git reports it could not read even when Git exits 0 (a `default` after an unreadable file, or the values before a syntax error in a blob). Reads from `file` or `blob` keep Git's messages untranslated even with `localizedMessages: true`, so that such a failure is still recognised.
