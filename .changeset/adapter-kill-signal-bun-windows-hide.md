---
'type-git': patch
---

The built-in Node, Bun and Deno execution adapters now honor `SpawnOptions.killSignal`: when the call's `AbortSignal` fires, they stop the child with that signal (`SIGTERM` when unset, as before). They used to ignore it and always send `SIGTERM`, although `getCapabilities()` reports `supportsKillSignal: true`. A `killSignal` other than `SIGTERM` or `SIGKILL` throws `TypeError` when the process would be spawned. The runner still does not set `killSignal`, so calls through `TypeGit` behave as before; it matters to callers that drive an adapter directly.

The Bun adapter accepts `windowsHide`, like the Node adapter: `new BunExecAdapter({ windowsHide: true })`, `createBunAdapters({ windowsHide: true })` and `TypeGit.create({ windowsHide: true })` from `type-git/bun` pass Bun's `windowsHide` to every spawned process. A value that is not a boolean throws `TypeError`. New exported types: `BunExecAdapterOptions`, `BunAdaptersOptions`.

An aborted call no longer waits for descendants of the Git process. Aborting a fetch, pull, clone or push over HTTP while Git waited on the server stopped `git` itself, but `git-remote-http` and `fetch-pack` kept running and held the output pipes, so the call did not settle until the server answered or closed the connection. The built-in adapters now stop waiting for output 100 ms after the aborted process has exited and resolve with `aborted: true`: the Node adapter keeps the output read so far (also in `spawnStreaming`, whose line iterations now end instead of waiting), and the Bun and Deno adapters return empty output. The descendants themselves are still not stopped. See the Cancellation section of docs/adapters.md for the details.
