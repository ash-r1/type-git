---
'type-git': patch
---

A value outside an option's type, as JavaScript callers or untyped input pass it, is now refused with a `GitArgumentError` instead of being dropped, which left Git's default or configured behavior in place. Calls that passed such values ran in the previous release and now throw:

- `pull()`: `rebase`, `recurseSubmodules`, `log`, `gpgSign`
- `merge()`: `log`, `gpgSign`
- `cherryPick()`, `revert()`, `rebase()`: `gpgSign` (a boolean, a key ID or `'no'`)
- `merge()`, `pull()`, `rebase()`, `revert()`, `cherryPick()`: an empty `gpgSign`, which used to become a bare `-S` and sign with the default key
- `fetch()`: `recurseSubmodules`
- `push()`: `recurseSubmodules` (an empty string included), `signed` (`'yes'` included; use `true`)
- `diff()`: `detectRenames`, `detectCopies`, `detectRewrites` (a boolean or a string such as `'50%'`)
- `lfsPull()`: an empty `remote`, and an `include` or `exclude` that is not an array (this used to fail with a `TypeError`)
- `lfsFetch()`, `lfsLock()`, `lfsUnlock()`, `lfsLocks()`: an empty `remote`, which used to be dropped so that the default remote was used
