---
'type-git': patch
---

`clone()` refuses `noTags` together with `mirror`, at compile time and at runtime (`clone.mirror-noTags`). Git accepted the pair but still copied every tag, because a mirror fetches `+refs/*:refs/*`, and later fetches of the mirror keep copying them.
