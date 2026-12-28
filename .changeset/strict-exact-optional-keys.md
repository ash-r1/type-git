---
'type-git': patch
---

Type-check strict `command()` calls as fast with `exactOptionalPropertyTypes` as without it. Every optional key of a rule requirement now accepts `undefined` where it is written, instead of the requirement being walked again for every call under that setting. The calls accepted and refused do not change under either setting; a new test compares the rule kinds and predicates with and without the setting.
