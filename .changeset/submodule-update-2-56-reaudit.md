---
'type-git': patch
---

Audit `submodule update` against Git 2.56.1 again. Git 2.56 lets the helper accept `-i`, so
`git submodule update -i` now works like `--init`. The strict runner already probes the
installed helper and accepts `-i` when it does; the native submodule corpus now runs on Git
2.56.1 with that helper.
