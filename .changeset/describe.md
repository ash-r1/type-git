---
"type-git": patch
---

Add `describe(repo, commitish?, opts)` for `git describe`. It runs Git once with the options given and returns the description as Git prints it (and, for a blob, the path after the first `:`). With `long`, the description is also read apart into the tag (or ref with `all`), the distance, the abbreviated object name and the `dirty` / `broken` state, even when a tag name itself contains `-<n>-g`. Options: `all`, `tags`, `contains`, `abbrev`, `candidates`, `exactMatch`, `long`, `match`, `exclude`, `always`, `firstParent`, `dirty` and `broken`. Combinations Git rejects (a commit with `dirty` or `broken`, `abbrev: 0` with `long`) or ignores (`contains` with `long`, `dirty`, `broken`, `abbrev`, `candidates`, `exactMatch`, `firstParent` or `tags`, and `all` with `match` or `exclude`, which Git before 2.56 ignores there), and marks that could not be read apart from a blob path (or, with `long`, from the object name), are refused before Git runs.
