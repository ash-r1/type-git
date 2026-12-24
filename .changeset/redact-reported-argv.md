---
"type-git": patch
---

`GitError.context.argv`, `GitError.context.firstProbe.argv` and the `argv` of audit events replace the user information of URLs (`https://user:token@host/...` becomes `https://***@host/...`) and the values of `http.extraHeader` (also `http.<url>.extraHeader`) with `***`. The argv passed to Git is unchanged.
