---
'type-git': patch
---

Check `gc` against Git 2.55.0 and close its audit. The strict API now refuses, at runtime and for literal types, a final `--prune` value that Git cannot parse as an expiry date (for example `--prune=` or `--prune=bogus`); a bare `--prune` and `--no-prune` are still accepted.
