---
"type-git": patch
---

`GitError.context.argv`, `GitError.context.firstProbe.argv` and the `argv` of audit events replace the user information of URLs (`https://user:token@host/...` becomes `https://***@host/...`) and the values of `http.extraHeader` (also `http.<url>.extraHeader`, as one `key=value` word, after `-c` or `--config=`, or as the word after the key) with `***`. The argv passed to Git is unchanged. Only the argv is redacted: Git's own output (`stderr`, `onTrace` lines), proxy credentials written without a scheme and inline `credential.helper` scripts are reported as they are.
