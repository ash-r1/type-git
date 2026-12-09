---
'type-git': patch
---

Check `rev-list` against Git 2.55.0 and close its audit. The strict builder now refuses `-h`
beside other words (Git prints usage), an empty revision or path, and a detached `-I`, `-O` or
`--default` value of `--` (Git takes it as the path separator). Because `rev-list` scans every
raw argument for `-z`, `--exclude-promisor-objects` and `--missing=<action>` before parsing,
those words are refused as paths after `--` and as detached option values, so they cannot
silently switch an option on.
