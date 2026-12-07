---
'type-git': patch
---

Classify transport failures from the messages real Git prints, so that `GitError.category`, `isRetryable()` and `needsAuthentication()` give the right answer for them.

- HTTP(S) failures that Git reports as `fatal: unable to access '<url>': <curl error>` are now `network`: an unresolvable host, a refused or reset connection (`Failed to connect to …`, `Couldn't connect to server`, `Recv failure`), an empty or truncated reply, a transfer stopped by `http.lowSpeedLimit` / `http.lowSpeedTime`, and HTTP 502, 503 and 504. Before, only messages that start with `fatal: Could not resolve host` or carry `Connection timed out` / `Connection refused` were matched, which current Git and curl rarely print, so most of these failures were `unknown`.
- A refused `git://` connection (`fatal: unable to connect to <host>:`) is `network`.
- HTTP 403 (`The requested URL returned error: 403`) is `auth`, like 401.
- A missing repository (`… does not appear to be a git repository`, printed for a missing local path, a `file://` URL or an unknown remote name, followed by `Could not read from remote repository`) is no longer `network`, so it is not reported as retryable.
