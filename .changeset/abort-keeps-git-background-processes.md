---
'type-git': patch
---

An abort, `SpawnHandle.kill()` and disposing a handle leave Git's own background processes
running: `git fsmonitor--daemon` and `git credential-cache--daemon`, which can stay in Git's
process group on POSIX (the fsmonitor daemon before Git 2.55) and were signalled with it, as a
terminal's Ctrl-C would, and on Windows also the automatic `git maintenance run --detach`, which
Git for Windows runs under Git and which would leave its lock files if ended. They are recognized
also when Git is installed at a path with spaces.
