---
'type-git': patch
---

Check `rev-list` against Git 2.55.0 and close its audit. The strict builder now refuses an empty revision (unless an earlier `--ignore-missing` skips it) or path, an empty `--default` without another revision source, and a detached `-I`, `-O`, `-S`, `-G` or `--default` value of `--` (Git takes it as the path separator). Because `rev-list` scans every raw argument for `-z`, `--exclude-promisor-objects` and `--missing=<action>` before parsing, those words are refused as paths after `--` and as detached option values, so they cannot silently switch an option on. A `-h` beside other words stays a help request, but the checks Git still makes before its usage exit (the raw scan and revision parsing) now apply to it.
