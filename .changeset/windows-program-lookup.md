---
"type-git": patch
---

On Windows, the Node and Bun adapters resolve a program given by name only (such as the default `git`) against the `PATH` of the child environment before spawning it, and pass the absolute path to the spawn. The program found on `PATH` runs regardless of the files in the working directory, which is the repository directory for most repository commands. A name not found on `PATH` fails with `ENOENT` (`SpawnFailed`) instead of being looked up in the working directory. The Deno adapter already looked names up on `PATH` only and is unchanged, as are other platforms and program paths that contain a directory.
