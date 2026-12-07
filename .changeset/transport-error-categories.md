---
'type-git': patch
---

Classify transport failures from the messages real Git prints, so that `GitError.category`, `isRetryable()` and `needsAuthentication()` give the right answer for them.

- HTTP(S) failures are now `network` when Git reports a curl error that means the server could not be reached or the transfer broke off: an unresolvable host, a refused, reset or timed-out connection (`Failed to connect to …`, `Couldn't connect to server`, `Recv failure`, `Connection was reset`), an empty or truncated reply (`transfer closed with …`, or `end of response with … bytes missing` from curl 8.6 and later), a transfer stopped by `http.lowSpeedLimit` / `http.lowSpeedTime`, and HTTP 502, 503 and 504. This covers both forms Git prints, `fatal: unable to access '<url>': …` and `error: RPC failed; … curl <code> …` (during the pack transfer). Before, only messages that start with `fatal: Could not resolve host` or carry `Connection timed out` / `Connection refused` after `fatal: unable to access` were matched, which current Git and curl rarely print, so most of these failures were `unknown`. The curl errors are read only on those Git lines, so hook output or `remote:` lines that mention a connection are not taken for a network failure.
- A refused `git://` connection (`fatal: unable to connect to <host>:`) is `network`.
- HTTP 403 is `auth`, like 401.
- A missing repository (`… does not appear to be a git repository`, printed for a missing local path, a `file://` URL or an unknown remote name, followed by `Could not read from remote repository`) is no longer `network`, so it is not reported as retryable. When that message appears, the error is `unknown` even if another remote of the same `fetch --all` failed with a network error.
