---
'type-git': patch
---

Values outside the light option types, as JavaScript callers or untyped input can pass them, are no longer dropped or split:

- `clean()`, `stashPush()`, `log()` and `diff()` refuse a `paths` that is not an array. A string was spread into one path per character, so `'a.txt'` also named `.`, which matches every file (with `clean({ force: true })` this removed every untracked file).
- `push()` passes an empty `remote` or `refspec` to Git, which refuses it, and refuses an empty or non-string `repo`. They were dropped, so the push went to the default remote.
- `merge()` and `pull()` refuse an `ff` other than `'only'`, `'no'`, `true` or `false`, and `remoteAdd()` refuses a `mirror` other than `'fetch'` or `'push'`. Such values were dropped.
- `clone()` refuses `branch`, `revision`, `template`, `referenceIfAble`, `bundleUri` and its other string options when they are not strings. An array was dropped.
