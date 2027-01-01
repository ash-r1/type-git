---
'type-git': patch
---

Hide the request headers that older Git prints under `GIT_CURL_VERBOSE`. Git 2.25, for example,
prints libcurl's own verbose output: only the request line is marked (`> GET ...`), and the header
lines after it are bare (`Authorization: Bearer ...`, `Cookie: ...`, `Proxy-Authorization: ...`).
Their values are now replaced by `***` in the `stderr` and message of a `GitError`, the `stderr` of
an audit `end` event, and the lines passed to `onTrace`. So are the query of the request target
(`> GET /r?token=... HTTP/1.1`) and a cookie that libcurl reports adding (`* Added cookie ...`).
The HTTP/2 info lines libcurl itself prints (`* [HTTP/2] [1] [authorization: ...]`,
`* h2h3 [cookie: ...]`, a `:path` with a query), the query of a relative redirect target
(`< Location: /r2?access_token=...`, also `<= Recv header: Location:`) and the NTLM or Negotiate
token of a server's challenge are hidden too. Newer Git marks each header line
(`=> Send header:`), and those lines were already hidden.

A reason that `git lfs` prints on stdout leaves out the locking-API warning and the
`$ git config ...` line it suggests, as on stderr, and hides the value of an `Authorization` or
`Cookie` line.
