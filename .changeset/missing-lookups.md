---
'type-git': patch
---

`repo.symbolicRef(name)` (read mode) now returns `undefined`, as its return type already said, when `name` is not a symbolic ref or does not exist, for example a detached `HEAD`. It runs `git symbolic-ref --quiet <name>` and maps Git's exit 1 to `undefined`; other failures, such as an invalid ref name (exit 128) or a cancelled call, still throw `GitError`. Before, every read of a non-symbolic ref threw. The read and write forms now have separate overloads: `symbolicRef(name)` returns `Promise<string | undefined>` and `symbolicRef(name, newRef)` returns `Promise<undefined>`.

`repo.remote.getUrl(name, { allowMissing: true })` (worktree and bare repositories) returns `undefined` when the remote is not configured (Git exits with 2, `No such remote`) instead of throwing; its return type is then `Promise<string | undefined>`. Without `allowMissing`, a missing remote still throws `GitError` and the return type stays `Promise<string>`. The new options type is `RemoteGetUrlOpts`.
