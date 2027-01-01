---
"type-git": patch
---

Hide the token of an NTLM or Negotiate challenge (`WWW-Authenticate` or `Proxy-Authenticate`) in the trace format of newer Git (`<= Recv header: WWW-Authenticate: Negotiate <token>`, printed under `GIT_CURL_VERBOSE` and `GIT_TRACE_CURL`). Only the older format (`< WWW-Authenticate: ...`, Git 2.25) was hidden, so with newer Git (checked with 2.43, 2.56 and 2.98) the token reached the `GitError` message and `stderr`, the audit `end` event and `onTrace`. Basic and Bearer challenges, which carry no token, are left as they are.
