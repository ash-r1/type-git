---
'type-git': minor
---

Add the function API alongside the classes. Every command is now also a function that takes a repository or a context as its first argument: `status(repo)`, `branchCreate(repo, name)`, `clone(ctx, url, path)`.

- A context is a plain object holding the runtime adapters and the execution settings (`{ runtime: node, env }`). `createContext()` from `type-git/node`, `type-git/bun` or `type-git/deno` builds one without running anything, and `node` / `bun` / `deno` are the runtimes themselves.
- `openRepo()`, `openBareRepo()`, `openAnyRepo()`, `init()` and `clone()` take a context. `checkVersion(ctx)` checks the Git version only when you call it (`legacy` or `minimum` change the required version).
- Repository-independent global configuration and Git LFS installation are `globalConfigGet()`, `globalConfigSet()`, ... and `globalLfsInstall()` / `globalLfsUninstall()`.
- New entry points: `type-git/lfs` (Git LFS), `type-git/plumbing` (`revParse`, `lsTree`, ...) and `type-git/legacy` (`checkout`).
- `type-git/strict` adds `command(target, name, args)`, which takes a repository or a context.

The classes (`createGit()`, `TypeGit`, `strict()`) keep working and now run the same functions. A repository the functions open is still a class instance for now, so it can be passed to both APIs.
