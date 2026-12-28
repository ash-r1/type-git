---
'type-git': patch
---

On Windows, aborting a command (and `SpawnHandle.kill()` or disposing a handle) also ends the
processes Git started that would keep running, such as the remote helper of an aborted `clone`,
`fetch` or `push` over HTTP, which kept its connection open. After ending Git as before, the
built-in Node, Bun and Deno adapters start Windows PowerShell without waiting for it; it ends
only the descendants created while the aborted process ran, checked by their creation times,
so a process that merely names a reused pid as its parent is left alone (within the 20 ms before
the spawn that Windows' coarser creation times need, only Git's own processes are taken). Deno does this only
with an unscoped `--allow-run` and access to the `SystemRoot` variable.
