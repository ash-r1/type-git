---
"type-git": patch
---

The strict `command()` types work under `exactOptionalPropertyTypes`. With that setting every call was a type error, even `command(repo, 'status', [])`: an option that was not given is `undefined` in the checked state, and a rule's requirement on an optional key did not accept `undefined` there. An optional option value may also be given as `undefined` (`['--signed', undefined]`), as without the setting. The npm integration test now also type-checks its file with `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` and the other stricter settings.
