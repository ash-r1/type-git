---
"type-git": minor
---

`openRepo`, `openAnyRepo` and `openBareRepo` no longer fall back to `git --git-dir <path>` when
`git -C <path>` refuses the repository for its owner (`detected dubious ownership`, see
`safe.directory`): opening fails with `Not a git repository: <path> (<fatal: line>)`, as Git
itself would. A bare repository refused by `safe.bareRepository=explicit` still opens through
the fallback, unless Git also refuses it for its owner, which is checked with one more probe. The first probe now runs with untranslated messages, so the refusal is recognized
with `localizedMessages` too.
