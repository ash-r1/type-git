---
'type-git': patch
---

Behavior change: `lfsLocks()` throws a `GitError` when its request to the lock server fails, instead of returning `[]`. `git lfs locks --json` prints `[]` and exits 0 whatever the failure, so unless `local` or `cached` is set the command now runs with `GIT_TRACE=1` (in place of any `GIT_TRACE` the context or `env` sets), still once, and the error is thrown when the last answer was 400 or more or the last request got none (kind `NonZeroExit`, exit code 0; category `auth` for 401, 403 and 407, `lfs` for 404, 429 and 5xx, `network` for no answer). With no request in the trace, a `fatal:` or `error:` line also throws; a `fatal:` line before an answer below 400 does not. A later page of a long listing is checked only after a page body git-lfs traced on one line (after a pretty-printed body, a failed later page still gives what came before). A remote without an HTTP lock server still gives `[]`.

Behavior change, error categories of git-lfs failures:
- The default message of a 404 answer (`Repository or object not found:`) after the prefix of `git lfs lock` or `unlock` is `lfs` for every lock command, no longer `permission` with `lfsLockFailure()` `'lock-refused'` or `'unlock-refused'` (or `unknown` for the lock search of an unlock by path), and `isRetryable()` is false for it, as for the same 404 from `lfsLocks()`.
- A push whose lock verification (`lfs.locksverify`) the server refused with 401 or 403 (`error: Authentication error: ...`) is `auth`, so `needsAuthentication()` is true.
- A 5xx or 429 answer for one object of a batch (`[<oid>] ...: [503] ...`) is `lfs` and retryable, no longer `unknown` (a 507 was already `lfs` and stays not retryable).

`GitError.lfsLockFailure()` now documents two failures git-lfs prints like a refusal: a 5xx or 429 answer that carries the server's own message, and git-lfs 2's `Lock failed: Error` for a 429 with `Retry-After`.

The `GitArgumentError` for an LFS `include` / `exclude` pattern made only of `/` and `\` (such as `//`) now says that it names no path and why (Git LFS 3 matches no file with it, Git LFS 2 every file), no longer that the pattern "must not be empty".
