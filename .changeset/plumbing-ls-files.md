---
"type-git": patch
---

Add `lsFiles()` to `type-git/plumbing`. It runs `git ls-files -z` once and returns one entry per record, with the path relative to the handle's directory. `tags`, `stage`/`unmerged` and `eol` add the status tag, the mode, object name and stage, and the line endings; the return type follows those options. The selectors, exclude patterns, `directory`, `errorUnmatch`, `withTree`, `recurseSubmodules`, `deduplicate`, `sparse` and `paths` map to Git's options. Combinations Git refuses are refused by the types and at runtime (except `recurseSubmodules` with `stage`, which Git refuses before 2.36), as is `stage` with `others` or `killed`, whose entries Git prints without index fields. Options that would change nothing in the combination given, such as exclude patterns without `others`, `ignored` or `killed`, are refused at runtime. An empty path and an empty exclude pattern are refused too, and `env` reaches Git like the other functions' common options.
