---
'type-git': patch
---

Check the 14 `bisect` subcommands against Git 2.55.0 and close their audits. The strict API now refuses, at runtime and for literal types, a `bisect start` term whose `refs/bisect/<term>` is not a valid refname (for example `a..b`, `x.lock` or a term with a space), an empty word before `--` in `bisect start`, an empty commit for `bisect reset`, an empty log file name for `bisect replay`, and an empty revision for `bisect good`, `bad`, `old`, `new` and `skip`, which Git refuses in every repository. As before, `bisect start` reads its option words as options wherever they appear; Git reads an option word as a pathspec once an earlier word is not a commit.
