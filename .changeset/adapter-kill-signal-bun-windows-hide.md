---
'type-git': patch
---

The built-in Node, Bun and Deno execution adapters now honor `SpawnOptions.killSignal`: when the call's `AbortSignal` fires, they stop the child with that signal (`SIGTERM` when unset, as before). They used to ignore it and always send `SIGTERM`, although `getCapabilities()` reports `supportsKillSignal: true`. A `killSignal` other than `SIGTERM` or `SIGKILL` throws `TypeError` when the process would be spawned. The runner still does not set `killSignal`, so calls through `TypeGit` behave as before; it matters to callers that drive an adapter directly.

The Bun adapter accepts `windowsHide`, like the Node adapter: `new BunExecAdapter({ windowsHide: true })`, `createBunAdapters({ windowsHide: true })` and `TypeGit.create({ windowsHide: true })` from `type-git/bun` pass Bun's `windowsHide` to every spawned process. A value that is not a boolean throws `TypeError`. New exported types: `BunExecAdapterOptions`, `BunAdaptersOptions`.
