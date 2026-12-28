---
"type-git": patch
---

`stashCreate()` documents that Git 2.98 answers nothing to stash (`undefined`) when only file timestamps changed, where earlier Git exits 1 without a message and the function throws.
