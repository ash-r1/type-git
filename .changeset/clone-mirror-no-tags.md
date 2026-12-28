---
'type-git': patch
---

`clone()` refuses `noTags` together with `mirror`, at compile time and at runtime (`clone.mirror-noTags`). Git accepts the pair but still copies every tag, because a mirror fetches `+refs/*:refs/*`, and later fetches of the mirror keep copying them. Since Git 2.49 every mirror already records `tagOpt=--no-tags`, so `noTags` changed nothing; before 2.49 it only stopped tag auto-following on later fetches with an explicit refspec.

A `boolean` variable for `noTags` or `mirror` (`{ mirror: flag, noTags: true }`) no longer compiles, because the types cannot tell whether it turns the option on; narrow it first. So does spreading a variable annotated with the option type (`const base: CloneOpts = ...`) and adding the other key, such as `{ ...base, noTags: true }`, since `mirror` may then be set.
