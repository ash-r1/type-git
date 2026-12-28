---
'type-git': patch
---

Type-check each strict `command()` call faster again. Since 0.12.10 every optional key of every rule requirement was rewritten to also accept `undefined`, which is needed only under `exactOptionalPropertyTypes` and made each call about half again as expensive. That rewrite now runs only under that setting, and it reuses one type per option key instead of building new ones for every call. The calls accepted and refused do not change under either setting. A `commit -m` call now checks about 15 thousand type instantiations without the setting (about 23 thousand before this change) and about 19 thousand with it.
