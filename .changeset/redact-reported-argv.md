---
"type-git": patch
---

`GitError.context.argv`, `GitError.context.firstProbe.argv` and the `argv` of audit events replace the user information of URLs (`https://user:token@host/...` becomes `https://***@host/...`) and the values of `http.extraHeader` (also `http.<url>.extraHeader`, in a `key=value` word whatever option precedes it, every word after a bare key, as `git config` takes its value and value pattern, a `--value` pattern and a `--default` value) with `***`; a password may hold `@`, `/`, `?`, `#` or `://`. The message of a `GitArgumentError` has URL user information replaced too. The argv passed to Git is unchanged. Git's own output (`stderr`, `stdout`, `onTrace` lines), secrets in a URL query string, a password of digits followed by an unencoded `/` (which reads as a port), proxy credentials written without a scheme and inline `credential.helper` scripts are reported as they are.
