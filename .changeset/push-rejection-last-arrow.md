---
"type-git": patch
---

`GitError.pushRejections()` reads a ref Git itself rejected (`[rejected]`) by the last ` -> ` of the line, so a source revision that holds ` -> <word> (` (for example `:/a -> b (c)`) no longer splits early. Git's own reasons never hold ` -> `. For a ref the remote rejected, whose reason may hold ` -> `, the first arrow is still used, and the documentation now says so.
