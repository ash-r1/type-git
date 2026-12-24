---
"type-git": patch
---

`GitError.context.argv`, `GitError.context.firstProbe.argv` and the `argv` of audit events replace the user information of URLs (`https://user:token@host/...` becomes `https://***@host/...`) and the values of `http.extraHeader` (also `http.<url>.extraHeader`, in a `key=value` word whatever option precedes it, and every word after a bare key, as `git config` takes its value and value pattern) with `***`. The argv passed to Git is unchanged. Only the argv is redacted: Git's own output (`stderr`, `stdout`, `onTrace` lines), secrets in a URL query string, proxy credentials written without a scheme and inline `credential.helper` scripts are reported as they are.
