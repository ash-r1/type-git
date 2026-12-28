---
'type-git': patch
---

`clone()` refuses `noTags` together with `mirror`, at compile time and at runtime (`clone.mirror-noTags`). Git accepts the pair but still copies every tag, because a mirror fetches `+refs/*:refs/*`, and later fetches of the mirror keep copying them. Since Git 2.49 every mirror already records `tagOpt=--no-tags`, so `noTags` changed nothing; before 2.49 it only stopped tag auto-following on later fetches with an explicit refspec.
