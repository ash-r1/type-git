---
'type-git': patch
---

Fix: a command whose text output grows past the longest string V8 can hold (about 536 million characters, for example `show` of a commit with very large files) no longer crashes the process with an uncaught "RangeError: Invalid string length" under Node.js, and no longer leaves Git blocked on a full pipe (keeping the process alive) under Deno, where the call failed as `SpawnFailed`. The adapter stops Git (with its descendants) and the call rejects with a `GitError` of the new kind `OutputTooLarge` that names the command. A `spawnStreaming()` handle keeps streaming the lines instead, and only its `wait()` rejects with `OutputTooLarge`; Git is not stopped then. Read such output as bytes with strict `command()` and `{ stdout: 'bytes' }`, or narrow the command.

`GitErrorKind` gains the member `'OutputTooLarge'`, so code that switches over every kind with an exhaustive `never` check needs a case for it.
