---
"type-git": patch
---

`reset()` and `commit()` (and `commitEx()`) take `paths`, so `git reset [<commit>] -- <paths>` and `git commit [--include|--only] -- <paths>` can be written without a pathspec file. Before this, only `pathspecFromFile` named paths, and `include`/`only` could not be used with ordinary paths. type-git refuses the pairs Git refuses: paths with a `reset` mode of soft, hard, merge or keep, paths with `commit`'s `all` or a `reword:` fixup, `include` with neither paths nor a pathspec file, and paths together with a nonempty `pathspecFromFile`. `mode: 'mixed'` with paths is passed on; Git accepts it with a deprecation warning. `Commit.subject` and `Commit.body` now say what they hold: `body` keeps Git's trailing newline and is `''` for a subject-only message.
