---
"type-git": minor
---

`tagShow()` runs Git once (`git for-each-ref` on `refs/tags/<name>`) instead of two calls (`cat-file -t`, then `cat-file tag` or `rev-parse`). It now resolves to `undefined` when the tag does not exist, where it used to throw, and it only reads tags: a name that is not under `refs/tags/` (a branch, `HEAD`, an object ID) resolves to `undefined` instead of being reported as a lightweight tag. A name that cannot be a tag name is refused with `GitArgumentError` before Git runs.
