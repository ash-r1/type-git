---
"type-git": patch
---

Strict `diff-index` and `diff-files` now follow where `--ignore-missing` and `-g` are given. Git applies them only to the words after them, so a path word before either option still makes Git die on that option word, and type-git now refuses it. Only words that come after one of these options are left to Git. A lone `-` operand before `--` is now treated like an option word too: Git reads it as one, so `diff-files <path> -` and `diff-index <tree-ish> <path> -` are refused. The record of the words before the last option word is now kept only for commands whose rules read it.
