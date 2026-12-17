---
'type-git': patch
---

Audit `lfs env` and `lfs version` against git-lfs 3.8.0. Neither command reaches a refusal site in git-lfs: both accept and ignore any operands, `lfs env` registers only the help flag, and `lfs version` also takes `-c`/`--comics`. The strict grammar already matched this, and independent git-lfs runs now witness it, so both scopes are recorded as audited. `lfs version -h` prints a line saying git-lfs has no usage text for the command, and the native corpus now records that output as help.
