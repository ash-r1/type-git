---
'type-git': patch
---

`remotePrune()` with `dryRun` now returns the remote-tracking branches that would be pruned; it
used to return an empty list, because Git words those lines differently. It also reads Git's
untranslated output, so a translated locale no longer hides the pruned branches.
`submoduleList()` now reads each submodule's `.gitmodules` entry by its name, so the `url` and
`branch` of a submodule whose name differs from its path are no longer empty, and `name` is the
submodule's name instead of its path. An aborted `submoduleList()` now reports the abort instead of
returning an empty list.
`submoduleList()` also reads a submodule path that contains ` (...)`, or whose commit is described
by a tag name with spaces, and `remoteList()` reads the
fetch URL of a promisor remote, whose fetch line ends in its filter (such as ` [blob:none]`).
When `.gitmodules` names one path in two sections, the section that sets it last is used, as in
Git.
Like Git, it ignores a `.gitmodules` section whose name has a `..` component and a path or URL
that starts with `-`.
`submoduleList()` throws a `ParseError` instead of dropping entries when the index changes while
it reads the list.
