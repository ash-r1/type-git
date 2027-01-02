---
'type-git': patch
---

- **Behavior change:** an HTTP proxy that asks for credentials (HTTP 407: curl's `The requested URL returned error: 407` for an `http://` URL, `CONNECT tunnel failed, response 407` for `https://`, or `Received HTTP code 407 from proxy after CONNECT` with curl before 7.87) now gives `category` `auth`, so `needsAuthentication()` is `true`; it was `unknown`. The new `GitError.needsProxyAuthentication()` tells it from the server's own 401 or 403.
- **Behavior change:** when an HTTP(S) server's answer holds text with lines that start with `fatal:` or `error:` (Git prints it on `remote: ` lines before its own line), the `message` starts with Git's own line (`unable to access '<url>': ...`, `repository '<url>' not found`, `Authentication failed for '<url>'`) and the server's lines follow it with their `remote: `. Earlier the server's line, without `remote: `, was the message, so a server could word it like one of Git's. The category and the checks do not change.
- The guide says that a commit hook's output reaches `message`, `stderr` and the audit `end` event as the hook printed it, tokens included.
