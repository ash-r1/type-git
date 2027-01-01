---
'type-git': patch
---

**Behavior change:** with tracing on (`GIT_TRACE`, an `onTrace` callback, `GIT_CURL_VERBOSE`, `GIT_TRANSFER_TRACE`, `GIT_TRACE_PERFORMANCE`, ...), a failed git-lfs command gives the same `GitError` message, `category` and `lfsLockFailure()` as without it. Before, git-lfs's own trace lines (`<time> trace git-lfs: ...`, `<time> performance <step>: <seconds> s`) were read as messages, so the message of `lfsPush`, `lfsFetch`, `lfsPull`, `lfsLock` and `lfsUnlock` was a trace line, and under `GIT_CURL_VERBOSE` the category of `lfsLock` and `lfsUnlock` could change. The request and answer lines that `GIT_CURL_VERBOSE` writes (`> POST ...`, `< HTTP/1.1 500 ...`), the request and answer bodies, and the lines of an error git-lfs traces before it prints the same error are left out too. Git's own commands (`push`, `fetch`, `pull`, `clone`, `lsRemote`) already gave the same messages.
