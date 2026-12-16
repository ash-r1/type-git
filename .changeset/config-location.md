---
"type-git": patch
---

Repository config calls (`config.get`, `getAll`, `getRaw`, `list`, `set`, `add`, `unset`, `setRaw`, `unsetRaw`, `renameSection`, `removeSection`) can now select one configuration file: `location: 'local' | 'worktree' | 'global' | 'system'` or `file`, and, for reads, `blob` (`--blob`). Before, they always read the merged configuration and wrote `.git/config`. Giving more than one, an empty `file` or `blob`, or a blob to a write is refused before Git runs, as Git refuses it. A `file` or `blob` that Git cannot read throws instead of reading as an unset key, and a `default` with `blob` applies only when the blob resolves.
