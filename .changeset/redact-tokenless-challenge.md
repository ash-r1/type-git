---
'type-git': patch
---

A `WWW-Authenticate:` or `Proxy-Authenticate:` line in curl tracing that lists a challenge with no token before a comma (`Basic realm="x", Negotiate , Digest realm="y"`) keeps the challenges after it. Earlier, everything after `Negotiate` was replaced with `***`. Tokens and the challenges that carry one are hidden as before.
