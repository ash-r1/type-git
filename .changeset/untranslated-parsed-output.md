---
'type-git': patch
---

`clean()` returns the removed paths also in a context with `localizedMessages: true`: it read
Git's `Removing` / `Would remove` lines, which a translation changes, and returned an empty list.
`stashCreate()` and type-git's own Git probes (such as the one behind `depth` validation) also
keep Git's messages untranslated in such a context, and the `localizedMessages` documentation
now names `isLockConflict()` and `pushRejections()` among the results read from English messages.
