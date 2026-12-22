---
'type-git': patch
---

`command(repo, 'update-ref', ...)` now refuses the ref names that Git refuses before it touches a
ref: the pseudorefs `FETCH_HEAD` and `MERGE_HEAD`, a name that fails `check_refname_format` for
an update, and, for a delete or an update to the null object ID, a name that is not safe (such as
a lower-case one-level name). An empty new value is refused too. The `update-ref` audit against
Git 2.56.1 classifies every refusal site of `builtin/update-ref.c`, and a native corpus of 819
outcomes confirms the strict grammar; object names, ref locks and the `--stdin` protocol are left
to Git.
