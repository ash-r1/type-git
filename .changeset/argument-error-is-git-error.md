---
"type-git": minor
---

`GitArgumentError` now extends `GitError`, with the new kind `InvalidArgument`, so a `catch` that checks `instanceof GitError` also sees arguments refused before the requested command runs. Code that checked `instanceof GitError` first to mean "Git ran and failed" should check `instanceof GitArgumentError` (or `kind === 'InvalidArgument'`) before it, and an exhaustive `switch` on `GitErrorKind` needs the new case.
