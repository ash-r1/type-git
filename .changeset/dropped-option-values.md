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
- `lfsPull()`: an empty or `null` `remote`, which used to be dropped so that the default remote was used, and an `include` or `exclude` that is not an array (this used to fail with a `TypeError`)
- `lfsFetch()`, `lfsLock()`, `lfsUnlock()`, `lfsLocks()`: an empty `remote`, which used to be dropped so that the default remote was used; a `remote` that is not a string (such as `null`) is refused too
- An empty string where Git refuses one, or where no value of the type is empty, used to be dropped so that the command ran without the option. It is now refused in `status()` `ignoreSubmodules`, `diff()` `wordDiff`, `show()` `decorate`, `commit()` `trailer`, `cleanup` and `untrackedFiles`, `switch()` and `restore()` `conflict`, `merge()` and `pull()` `cleanup`, `fetch()` `filter`, `fetch()`, `pull()` and `clone()` `shallowExclude`, `cherryPick()`, `revert()` and `tagCreate()` `cleanup`, `tagCreate()` `trailer`, `checkout()` `conflict`, `rebase()` `whitespace`, and `configGetRaw()` and `globalConfigGetRaw()` `type`. `null` or another value that is not a string is refused in these options as well, except that `commit()` and `tagCreate()` `trailer` and `shallowExclude` also accept an array of strings. An empty `filter` used to fetch every object instead of failing, and an empty `shallowExclude` used to fetch the full history. An empty entry of an array (`commit()` and `tagCreate()` `trailer`, `shallowExclude`) was already passed to Git, which refused it; it is now refused before Git runs.
- `merge()` and `pull()` `ff`, and `remoteAdd()` `mirror`: a value outside the type whose text JSON cannot hold, such as a BigInt, is reported by its type in the `GitArgumentError`; it used to fail with a `TypeError` while the message was built.
