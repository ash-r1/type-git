---
'type-git': patch
---

Audit `worktree add` against Git 2.56.1 again. Git 2.56 no longer replaces a `-b` or `-B` name
with a guessed remote-tracking branch when the commit-ish does not resolve; it refuses the
commit-ish instead. The strict grammar already refused an invalid `-b`/`-B` name together with
a commit-ish, and that rule is now Git's own rather than a type-git restriction. Git 2.56 also
refuses a commit-ish or path-derived name that matches remote-tracking branches of several
remotes, and a path whose last component is empty; both depend on the repository or the file
system and are left to Git. The native worktree corpus runs on Git 2.56.1.
