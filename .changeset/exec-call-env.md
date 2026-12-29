---
"type-git": patch
---

Every command function now takes `env` in its options (`ExecOpts.env`) for that call only, such as
`git.commit(repo, { message, env: { GIT_COMMITTER_DATE: '...' } })` or
`git.fetch(repo, { env: { GIT_SSH_COMMAND: '...' } })`. Until now only `raw()` and `command()`
accepted it. An `env` passed to most other functions from JavaScript was ignored without a word;
a few (`branchCurrent`, `lfsStatus`, `merge({ quit })`, `stashList`, `configGet*`, `configList`
and the global config functions) applied it as `raw()` does, over type-git's own settings, and now
apply it as described below, so a `HOME`, `PATH` or `GIT_TEXTDOMAINDIR` passed to them no longer
overrides those settings.

The variables are laid over the context's `env` and reach every Git process the call starts,
including each process of the functions that run several (`commitEx`, `mergeEx`, ...). A handle
that the call returns (`clone`, `init`, `worktreeAdd`) does not keep them. The settings type-git
applies for reading Git's output still hold: messages stay untranslated unless the context sets
`localizedMessages` (a `GIT_TEXTDOMAINDIR` in `env` gives way), a handle's `home` replaces a
`HOME` in `env`, `pathPrefix` goes before a `PATH` in `env`, and the variables a function sets
itself (`GIT_LITERAL_PATHSPECS`, `GIT_LFS_SKIP_SMUDGE`, `GIT_LFS_FORCE_PROGRESS`) win. `raw()` and
`command()` keep applying their `env` over all of these. Variables that select another repository
(`GIT_DIR`, `GIT_WORK_TREE`, ...) are not refused; the adapters guide describes what they do.

On Windows, a variable in the context's `env` or the call's `env` now replaces an inherited
variable whose name differs only in case (such as `PATH` and `Path`) instead of reaching Git
next to it, so `pathPrefix` applies to the value Git uses. `openRepo()`'s `env` replaces the
context's variable the same way, and when one `env` object holds several case variants of a
name, the last one wins. A `__proto__` name in a context's or `openRepo()`'s `env` stays an
ordinary variable.
