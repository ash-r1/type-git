---
"type-git": patch
---

`diffEx()`, `mergeEx()` and `commitEx()` read their options once, when called. They run several
Git processes and await between them; a caller that changed the options object (or its `paths`
array or `env` object) while the call ran could give the later processes other options than the
first. Options read through a getter, as from a class instance, are still read.
