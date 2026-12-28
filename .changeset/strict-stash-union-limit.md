---
'type-git': patch
---

Fix a strict `command('stash', ...)` call whose argument lists are a union of a `stash show` list and a `stash push` list of 21 to 64 elements. The types reported "Type instantiation is excessively deep and possibly infinite"; each list is now checked within its own length limit.
