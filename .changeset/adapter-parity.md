---
'type-git': patch
---

The Node, Bun and Deno adapters now behave alike in three more places:

- Stopping the iteration of a `spawnStreaming` handle's `stdout` or `stderr` early closes that pipe under Bun and Deno too, so Git stops (`SIGPIPE`; under Bun on macOS, which starts its children with `SIGPIPE` blocked, exit code 141) as it does under Node, instead of running to the end while its whole output was collected for `wait()`.
- A process stopped by a signal reports `exitCode: -1` under Bun and Deno too, as the adapter contract says (they reported `128 + n`).
- Under Deno, `openRepo()` of a missing directory rejects with `NonZeroExit` and `Not a git repository: <path> (cannot change to '<path>': No such file or directory)`, as under Node and Bun, instead of `SpawnFailed`.

In every runtime, the error for a Git run that a signal stopped without a message on stderr now says `Git was stopped by SIGKILL` (for example) instead of `Git exited with code -1` (or `137` under Bun and Deno).
