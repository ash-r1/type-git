---
'type-git': patch
---

Report an absolute path that is a file as `NonZeroExit` (`Not a git repository: <path> (cannot change to '<path>': ...)`) on Windows too, where opening used to throw `SpawnFailed`. When the working directory fails to start but the path exists, `openRepo`, `openBareRepo` and `openAnyRepo` now let Git's own `-C` decide. Document why aborts keep `SIGTERM` and never escalate to `SIGKILL` (Git removes its lock files on `SIGTERM` only).
