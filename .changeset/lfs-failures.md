---
'type-git': patch
---

Tell more git-lfs failures apart (behavior changes in `category` and `message`), checked against git-lfs 3.8.1 and 2.13.3:

- New `GitError.lfsLockFailure()`: `'lock-refused'` and `'unlock-refused'` when the lock server refused `lfsLock` or `lfsUnlock` (the path is already locked, the lock is someone else's, the ID names no lock, or the user may not), `'no-matching-lock'` when `lfsUnlock` found no lock for the path, and `'uncommitted-changes'` when git-lfs refused to unlock a modified file. The two refusals now have `category` `'permission'` instead of `'unknown'`. Why the server refused is the server's own wording, which stays in `message`. A request that failed before the server answered (a network or TLS error, printed as `Post "<url>": ...`), a 5xx or 429 answer (`category` `'lfs'`) and a failed local `chmod` of the file are not refusals.
- A lock server git-lfs cannot reach (`Locking <path> failed: ... connection refused`, and the same after `unable to get lock ID:` or `Unable to unlock <id>:`) now has `category` `'network'`.
- A 401 or 403 from the LFS server, for the batch request or an upload without a message of its own (`Authorization error: <url>`) or for one object of a batch response (`[<oid>] ...: [403] ...`), now has `category` `'auth'`; a 404 without a message (`Repository or object not found: <url>`) and a batch request refused for lack of space (`batch response: Insufficient server storage: <url>`) have `category` `'lfs'` and are not retryable; git-lfs's `Fatal error: ` (a 5xx) and `Rate limit exceeded: ` (a 429) are `'lfs'` and retryable.
- `message` no longer cuts git-lfs's `Fatal error: <reason>` and `Authorization error: <url>` lines at their inner `error:`, and skips git-lfs's warning that the server's locking API is not turned on (`Locking support detected on remote ...`).
