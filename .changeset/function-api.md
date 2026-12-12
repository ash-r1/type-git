---
'type-git': minor
---

Replace the classes with plain functions (breaking). Every command is now a function that takes a context or a repository handle: `status(repo)`, `branchCreate(repo, name)`, `clone(ctx, url, path)`. A context is a plain object holding the runtime adapters and execution settings; `createContext()` from `type-git/node`, `type-git/bun` or `type-git/deno` builds one without I/O. `openRepo()`, `init()` and `clone()` return frozen `{ kind, workdir }` / `{ kind, gitDir }` handles.

- `TypeGit`, `createGit()`, `createGitSync()` and the method interfaces are removed. The Git version is no longer checked implicitly; call `checkVersion(ctx)` (with `legacy` or `minimum`) where you want the check.
- Git LFS functions move to `type-git/lfs`, plumbing helpers (`revParse`, `lsTree`, ...) to `type-git/plumbing`, and `checkout()` to `type-git/legacy`.
- `type-git/strict` exports `command(target, name, args)` instead of `strict()`.
- The main entry no longer re-exports the Node.js adapter; import it from `type-git/node`.

See the [0.9 migration guide](https://github.com/ash-r1/type-git/blob/main/docs/migrations/0.9.0.md) for the full method-to-function table.
