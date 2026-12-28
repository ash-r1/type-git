---
'type-git': patch
---

The Node, Bun and Deno adapters now behave alike in three more places:

- Stopping the iteration of a `spawnStreaming` handle's `stdout` or `stderr` early closes that pipe under Bun and Deno too, as under Node, instead of collecting the rest of the output for `wait()`. Git is not signalled: its next write to that pipe fails (`SIGPIPE`; under Bun on macOS, which starts its children with `SIGPIPE` blocked, a write error, after which Git exits with code 141). A Git that does not write there again keeps running; call `kill()` to stop it.
- A process stopped by a signal reports `exitCode: -1` under Bun and Deno too, as the adapter contract says (they reported `128 + n`).
- Under Deno, `openRepo()` of a missing directory rejects with `NonZeroExit` and `Not a git repository: <path> (cannot change to '<path>': No such file or directory)`, as under Node and Bun, instead of `SpawnFailed`.

In every runtime, the error for a Git run that a signal stopped without a message on stderr now says `Git was stopped by SIGKILL` (for example) instead of `Git exited with code -1` (or `137` under Bun and Deno).
