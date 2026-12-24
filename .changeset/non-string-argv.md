---
"type-git": patch
---

Reject values that are not strings where a string is expected. The operand checks of the convenience APIs (remotes, URLs, refs, revisions, refspecs, tag and branch names, LFS object IDs and the like) and every argv word passed to the Git process, including `raw()`, now throw `GitArgumentError` for an array, a number, `null`, a `String` object or any other non-string value, instead of converting it to text. A list option given as a single string is also refused instead of being read character by character.
