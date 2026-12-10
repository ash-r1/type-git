---
'type-git': patch
---

Check `symbolic-ref` against Git 2.55.0 and close its audit. The strict `command('symbolic-ref', …)` now refuses what Git refuses in every repository: a name that is not a valid reference name when reading or deleting, a name that Git will not update (a pseudoref such as FETCH_HEAD, a lowercase name outside `refs/`, or a path that leaves `refs/`) when setting, a target that is not a valid reference name (one level allowed), and a HEAD target outside `refs/` (a target typed as a template such as `` `${string}/main` `` or a union is left to the runtime check). A native corpus of 1,115 Git outcomes checks each option word with thirty-three operand shapes, ordered pairs of known option words with a name and with a name and a target, and five fixed sequences.
