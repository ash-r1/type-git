---
'type-git': patch
---

Type-check each strict `command()` call faster again, as fast with `exactOptionalPropertyTypes` as without it. Since 0.12.10 every optional key of every rule requirement was rewritten on each call to also accept `undefined`, which made each call about half again as expensive. Every optional key now accepts `undefined` where it is written, so nothing is rewritten per call. The calls accepted and refused do not change under either setting; a new test compares the rule kinds and predicates with and without the setting.
