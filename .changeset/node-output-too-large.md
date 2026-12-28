---
'type-git': patch
---

Fix: with the Node.js adapter, a command whose text output grows past the longest string Node.js can hold (about 536 million characters, for example `show` of a commit with very large files) no longer crashes the process with an uncaught "RangeError: Invalid string length". The adapter stops Git and the call rejects with a `GitError` of the new kind `OutputTooLarge` that names the command. Read such output as bytes with strict `command()` and `{ stdout: 'bytes' }`, or narrow the command.
