---
'type-git': patch
---

`repo.symbolicRef(name)` (read mode) now returns `undefined`, as its return type already said, when `name` is not a symbolic ref or does not exist, for example a detached `HEAD`. It runs `git symbolic-ref --quiet <name>` and maps Git's exit 1 to `undefined`; other failures, such as an invalid ref name or a symbolic ref loop (exit 128) or a cancelled call, still throw `GitError`. Before, every read of a non-symbolic ref threw. The read and write forms now have separate overloads: `symbolicRef(name)` returns `Promise<string | undefined>` and `symbolicRef(name, newRef)` returns `Promise<undefined>`.

`repo.remote.getUrl(name, { allowMissing: true })` (worktree and bare repositories) returns `undefined` instead of throwing when the remote is not configured in the repository's own configuration (Git exits with 2, `No such remote`; a remote defined only in global or system configuration counts as missing, as it does for `git remote get-url`); its return type is then `Promise<string | undefined>`. Git before 2.30 exits with 128 for a missing remote; with those versions the name counts as missing when `git remote` does not list it. Without `allowMissing`, a missing remote still throws `GitError` and the return type stays `Promise<string>`. The new options type is `RemoteGetUrlOpts`.
