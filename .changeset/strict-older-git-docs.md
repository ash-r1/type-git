---
'type-git': patch
---

The README now explains how `type-git/strict` behaves on Git releases older than its pinned Git 2.55.0 grammar. Where an older Git refuses an argv, the result carries Git's own refusal. Where an older Git accepts an argv that 2.55 refuses, strict refuses it before running Git. The README lists the cases observed on Git 2.26 to 2.55 and suggests `raw()` for them.
