---
"type-git": patch
---

The strict `branch` grammar now refuses an empty `--delete-merged` pattern, which Git 2.56 refuses after parsing whatever the repository holds; a help word anywhere in argv still prints help first. With this check `branch` is fully audited against Git 2.56.1.
