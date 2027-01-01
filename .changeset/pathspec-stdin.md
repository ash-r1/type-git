---
'type-git': patch
---

The functions that take `pathspecFromFile` (`add`, `checkout` with paths, `commit`, `commitEx`, `commitDryRun`, `reset`, `restore`, `rm`, `stashPush`) take `stdin`, the list Git reads with `pathspecFromFile: '-'`. Behavior change: `pathspecFromFile: '-'` without `stdin`, or with an empty one, is refused with `GitArgumentError` before Git runs (the types accept it), as is `stdin` without `'-'`; before, Git read empty input, so `reset` and `stashPush` acted on every path. The documentation (with a new guide section) explains how a returned file name that is not valid UTF-8, which comes back C-quoted, is passed back: one name per line in `pathspecFromFile`, where Git unquotes a line that starts with `"`.
