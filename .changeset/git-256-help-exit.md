---
"type-git": patch
---

Keep the typed object-filter and integer-width checks working with Git 2.56. Git 2.56 exits 0 instead of 129 when `-h` is requested directly, so the readonly probes that end in `-h` (`clone --filter=blob:limit=0b1`, `clone --filter=combine:...`, the `pack-objects --max-pack-size=-0` sign check and the decimal-callback family checks) no longer recognized the usage and silently left those values to Git. They now accept the usage with either exit status.
