---
'type-git': patch
---

`rebase()` now refuses at compile time, as it already did at runtime, an apply option (`apply` or `whitespace`) together with an option that makes Git choose the merge backend: `root` without `onto`, `reapplyCherryPicks` without `keepBase`, or `ignoreWhitespace` without `apply` next to `whitespace`. Git refuses these with "requires the merge backend" or "apply options and merge options cannot be used together". The runtime error now names the specific rule (for example `rebase.apply-root-without-onto`, formerly `rebase.apply-implied-merge`).
