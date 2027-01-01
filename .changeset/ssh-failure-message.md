---
'type-git': patch
---

**Behavior change:** when ssh cannot connect, log in or verify the server, the `GitError` message of `clone`, `fetch`, `pull`, `push` and `lsRemote` now starts with the lines ssh printed for the reason (`<user>@<host>: Permission denied (publickey).`, `ssh: connect to host ...: Connection refused`, `ssh: Could not resolve hostname ...`, `Host key for <host> has changed ...` or `No <type> host key is known for <host> ...` with `Host key verification failed.`, plink's `FATAL ERROR: ...`), followed by Git's `Could not read from remote repository.`, which was the whole message before. A server's banner, `remote:` lines and ssh's warnings are not taken for the reason, and the `category` does not change. The error handling guide describes the ssh failures and why a host key ssh cannot verify is `unknown`.
