---
'type-git': minor
---

Remove the classes; only the plain functions that 0.10 added remain (breaking). Every command is a function that takes a context or a repository handle: `status(repo)`, `branchCreate(repo, name)`, `clone(ctx, url, path)`. A context is a plain object holding the runtime adapters and execution settings; `createContext()` from `type-git/node`, `type-git/bun` or `type-git/deno` builds one without I/O. `openRepo()`, `init()` and `clone()` return frozen `{ kind, workdir }` / `{ kind, gitDir }` handles; a hand-written value of that shape is refused by the type checker and when a command runs.

- `TypeGit`, `createGit()`, `createGitSync()` and the method interfaces are removed. The Git version is no longer checked implicitly; call `checkVersion(ctx)` (with `legacy` or `minimum`) where you want the check.
- Repository methods such as `repo.lfs.pull()`, `repo.revParse()` and `repo.checkout()` become the functions in `type-git/lfs`, `type-git/plumbing` (`revParse`, `lsTree`, ...) and `type-git/legacy` (`checkout()`).
- `strict()` is removed from `type-git/strict`; use `command(target, name, args)`.
- The main entry no longer re-exports the Node.js adapter; import it from `type-git/node`.

See the [0.11 migration guide](https://github.com/ash-r1/type-git/blob/main/docs/migrations/0.11.0.md) for the full method-to-function table.
