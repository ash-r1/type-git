---
"type-git": patch
---

On Windows, the Node and Bun adapters resolve a program given by name only (such as the default `git`) against the `PATH` of the child environment before spawning it, and pass the absolute path to the spawn. The working directory, which is the repository directory for most repository commands, is no longer searched before `PATH`; it is searched only where a `PATH` entry names it (a relative entry resolves against it, as before). A name not found on `PATH` fails with `ENOENT` (`SpawnFailed`). `PATH` entries are split and unquoted as libuv does, except that an entry left empty by its quotes is skipped. The Bun adapter also passes one key of each case-insensitive group of environment variables on Windows (the one Node passes), and the Node adapter's `spawnStreaming` reports a program it cannot find through `wait()`. The Deno adapter already looked names up on `PATH` only and is unchanged, as are other platforms and program paths that contain a directory.
