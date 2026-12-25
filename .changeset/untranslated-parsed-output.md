---
'type-git': patch
---

`clean()` and `branchList()` read Git's messages untranslated also in a context with
`localizedMessages: true`. `clean()` read Git's `Removing` / `Would remove` lines, which a
translation changes, and returned an empty list; `branchList()` reported `gone: false` for a
branch whose upstream is gone, because `git branch` translates `[gone]`. `stashCreate()` and
type-git's own Git probes (such as the one behind `depth` validation) also keep Git's messages
untranslated in such a context. Errors from these calls are therefore reported in English. The
`localizedMessages` documentation now also names `isLockConflict()` and `pushRejections()` among
the results read from Git's English messages.
