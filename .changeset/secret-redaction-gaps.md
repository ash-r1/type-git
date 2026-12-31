---
'type-git': patch
---

Hide more credentials in what type-git reports.

- The query string of a URL (`?access_token=...`, the signature of a presigned URL) is replaced by
  `***`, like URL user information, in the `argv`, `stderr` and message of a `GitError`, the argv
  and `stderr` of audit events, and the lines passed to `onTrace`.
- A line a credential helper printed that is not `<key>=<value>` (a helper that prints a bare
  token), which Git quotes as `warning: invalid credential line: <line>`, is replaced by `***`.
- The script of an inline `credential.helper` (`credential.helper=!...`, as `configOverrides` or
  `-c`) is replaced by `***` in argv.
- The `stdout` of an audit `end` event has URL user information, queries and `extraHeader` values
  replaced, and is `***` for a `git config` call that names an `extraHeader`: `remoteGetUrl()` and
  `remoteList()` no longer put the credentials of a remote URL in the audit log. The values the
  functions return, `GitError.context.stdout` and `raw()` results are unchanged.
