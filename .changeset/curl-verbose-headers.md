---
'type-git': patch
---

Hide the request headers that older Git prints under `GIT_CURL_VERBOSE`. Git 2.25, for example,
prints libcurl's own verbose output: only the request line is marked (`> GET ...`), and the header
lines after it are bare (`Authorization: Bearer ...`, `Cookie: ...`, `Proxy-Authorization: ...`).
Their values are now replaced by `***` in the `stderr` and message of a `GitError`, the `stderr` of
an audit `end` event, and the lines passed to `onTrace`. So are the query of the request target
(`> GET /r?token=... HTTP/1.1`) and a cookie that libcurl reports adding (`* Added cookie ...`).
Newer Git marks each header line (`=> Send header:`), and those lines were already hidden.
