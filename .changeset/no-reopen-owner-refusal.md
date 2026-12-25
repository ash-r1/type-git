---
"type-git": minor
---

`openRepo`, `openAnyRepo` and `openBareRepo` fall back to `git --git-dir <path>` only when
`git -C <path>` refuses a bare repository under `safe.bareRepository=explicit` and accepts it once
that rule is set aside. Any other refusal of the first probe, such as `detected dubious ownership`
(see `safe.directory`), now fails the open with `Not a git repository: <path> (<fatal: line>)`
instead of being bypassed by the explicit `--git-dir`. So does a `GIT_DIR` in the environment
that does not lead to a repository, which `git -C <path>` refuses too. The first probe runs with untranslated
messages, so the refusal is recognized with `localizedMessages` too. Under `sudo`, Git trusts
repositories owned by `SUDO_UID`; pass `inheritEnv: { add: ['SUDO_UID'] }` to keep that.
A `safe.directory` that reaches Git through a variable such as `XDG_CONFIG_HOME`, `GIT_CONFIG_GLOBAL` or
`GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_<n>`/`GIT_CONFIG_VALUE_<n>` also needs those variables in
`inheritEnv`, since the default list leaves them out.
