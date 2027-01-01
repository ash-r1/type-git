---
'type-git': patch
---

Hide more credentials in what type-git reports.

- The query string of a URL (`?access_token=...`, the signature of a presigned URL) is replaced by
  `***`, like URL user information, in the `argv`, `stderr` and message of a `GitError`, the argv
  and `stderr` of audit events, and the lines passed to `onTrace`.
- What a credential helper printed that Git cannot read and quotes back is replaced by `***`: a
  line that is not `<key>=<value>` (`warning: invalid credential line: <line>`, a helper that
  prints a bare token), and a `url=` value without a scheme or that does not parse.
- The script of an inline `credential.helper` (`credential.helper=!...`, as `configOverrides` or
  `-c`) and a `sendemail.smtpPass` value are replaced by `***` in argv.
- A `GIT_TRACE2_PERF` row and a `GIT_TRACE2_EVENT` line that echo a command line (`start`,
  `child_start`, `exec`, `alias`) keep only its program and command, as a `GIT_TRACE` line does;
  the `argv` of an event line becomes `[<program>, <command>, "***"]`.
- In a quoted URL (`unable to access '<url>'`), the query runs to the closing quote, so a quote
  inside an unencoded value does not end it. A space inside an unencoded query still ends it.
- The `stdout` of an audit `end` event has URL user information and queries replaced, and the
  values of `extraHeader`, `credential.*helper` and `sendemail.smtpPass` entries in what
  `git config` prints (`--list`, `--get-regexp`, `-z` with a value of several lines, and with
  `--show-origin` or `--show-scope`); it is `***` for a `git config` call that
  names an `extraHeader`, a credential helper or an SMTP password or that reads values by a
  pattern or URL without `--show-names` (`config get --regexp`, `--url`), and for a `git config`
  or `git var -l` listing
  without `-z` that holds such an entry (Git prints a line feed inside a value as it is, so the
  value's end cannot be told; a key whose subsection holds spaces, such as
  `credential.foo bar.helper`, counts too), and empty for `credential-store get` and `credential-cache get` (as for
  `credential fill`). So `remoteGetUrl()`, `remoteList()` and `configList()` no longer put a remote
  URL's credentials or a header value in the audit log. Other secrets Git prints on stdout are
  still reported, and so is binary stdout (`stdoutBytes`). Only the lines with a URL or an
  `extraHeader` mention are rewritten, so a large output costs a search, not a pass per line. The values the functions return,
  `GitError.context.stdout` and `raw()` results are unchanged.
