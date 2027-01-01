---
'type-git': patch
---

Redaction hides more secrets, and hides less that is not secret:

- **Behavior change:** the body of each HTTP answer that git-lfs traces (`trace git-lfs: HTTP: <piece>`, written under `GIT_TRACE`, `onTrace`, `GIT_CURL_VERBOSE` and `GIT_TRANSFER_TRACE`) is replaced with `***` in the `stderr` of a `GitError` and of an audit `end` event. A batch answer carries the `Authorization` header and the signed `href` of each action, which reached both before. The lines a piece continues on and the copy that `GIT_CURL_VERBOSE` writes are hidden too. A JSON body ends where its brackets close; any other body is taken to run up to the next trace line, so a message right after it is hidden in `stderr` as well (the error's message is read before redaction). Requests and answer statuses stay.
- **Behavior change:** the values of `core.sshCommand` (such as `sshpass -p <password> ssh`), `core.gitProxy`, `imap.pass`, `imap.tunnel`, `http.proxy`, `http.<url>.proxy` and `remote.<name>.proxy` are hidden like credential helpers and `extraHeader`: in the `stdout` of an audit `end` event (for example the `git config --list` that the untrusted open functions run, which lists global and system settings too), and in `-c <key>=<value>` argv. A `git config` listing without `-z` that names one of these keys is hidden whole, as one naming a credential helper is.
- A `WWW-Authenticate:` or `Proxy-Authenticate:` line in curl tracing that lists a challenge with no token before a comma (`Basic realm="x", Negotiate , Digest realm="y"`) keeps the challenges after it. Earlier, everything after `Negotiate` was replaced with `***`. Tokens and the challenges that carry one are hidden as before.
