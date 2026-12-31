---
"type-git": patch
---

`reset()` and `commit()` (and `commitEx()`) take `paths`, so `git reset [<commit>] -- <paths>` and `git commit [--include|--only] -- <paths>` can be written without a pathspec file. Before this, only `pathspecFromFile` named paths, and `include`/`only` could not be used with ordinary paths. type-git refuses the pairs Git refuses: paths with a `reset` mode other than `mixed`, paths with `commit`'s `all`, `include` with neither paths nor a pathspec file, and paths together with `pathspecFromFile`. `Commit.subject` and `Commit.body` now say what they hold: `body` keeps Git's trailing newline and is `''` for a subject-only message.
