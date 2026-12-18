---
'type-git': patch
---

The Bun and Deno execution adapters now also stop waiting for output when the abort comes after the process has exited while a descendant still holds the output pipes: `spawn` and `spawnBytes` resolve with `aborted: true` and empty output 100 ms after the abort, as the Node adapter already stopped waiting (it keeps the output read so far). They used to apply the 100 ms limit only when the abort came before the exit, and otherwise waited until the descendants closed the pipes. Their `spawnStreaming` still waits for the pipes to close.
