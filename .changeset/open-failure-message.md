---
"type-git": patch
---

Behavior change: the open functions (`openRepo`, `openBareRepo`, `openAnyRepo`, `openAnyRepoEx`
and the untrusted ones) start their error message with `Not a git repository: <path>` only when Git
says it found no repository. For any other refusal the message is Git's reason without `fatal: `,
followed by `(opening <path>)` unless it is Git's `cannot change to '<path>': ...`: for example
`detected dubious ownership in repository at '<path>' (opening <path>)`, `bad boolean config value 'x' for
'core.filemode' (opening <path>)`, `Expected git repo version <= 1, found 99 (opening <path>)`, or
`cannot change to '<path>': No such file or directory` for a path that does not exist. A probe that
printed no `fatal:` line gives `Could not open <path> (Git exited with code <n>)`. `kind` stays
`NonZeroExit`. `isNotRepository()` is `false` for a path that does not exist or is a file, as
before; code that caught those through the old message can check
`error.isNotRepository() || error.message.startsWith("cannot change to '")`.

Behavior change: an absolute path that the process may not enter is reported as Git reports a
relative one, as a `NonZeroExit` error `cannot change to '<path>': Permission denied` with
`category` `permission`, instead of `SpawnFailed` (`spawn git EACCES`), which read like a Git binary
that could not run. The same refusal from Git for a relative path also has `category`
`permission` now.
