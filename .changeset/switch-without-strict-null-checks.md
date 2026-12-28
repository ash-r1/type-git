---
'type-git': patch
---

Fix `switch()` for projects without `strictNullChecks`: a target such as `'-'` or `'HEAD~1'` with `detach` (or with `create: undefined`) was checked as a new branch name and refused, because a flag left out is `undefined` and `undefined` is assignable to `true` without the setting. The calls accepted and refused with the setting do not change. The README and the installation guide now say that `type-git/strict` needs `strictNullChecks` (part of `strict: true`): without it most `command()` calls are refused.
