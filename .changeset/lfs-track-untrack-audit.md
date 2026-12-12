---
"type-git": patch
---

Audit `lfs track` and `lfs untrack` against git-lfs 3.8.0. The strict types now refuse an operand that starts with a dash before `--` for Git LFS commands, as git-lfs (cobra) reads it as a flag and the runtime builder already refused it. A native corpus of 1017 git-lfs 3.8.0 runs covers the option and operand grammar of both commands.
