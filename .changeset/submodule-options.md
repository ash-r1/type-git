---
"type-git": patch
---

Add the remaining submodule options. `submoduleUpdate` accepts `requireInit` (`--require-init`, implies `init`, and also satisfies the `init` requirement of `filter`), `depth` (`--depth`, at least 1), `jobs` (`--jobs`, at least 1, as Git aborts on 0), `dissociate` (`--dissociate`) and `refFormat` (`--ref-format`, Git 2.47+). `submoduleAdd` accepts `dissociate` and `refFormat` (other values are refused before Git runs). `submoduleStatus` accepts `cached` (`--cached`). `submoduleSummary` accepts `cached` (`--cached`; combining it with `files` is refused before Git runs, as Git refuses it) and `forStatus` (`--for-status`). `submoduleAbsorbGitDirs` accepts `paths` to absorb only the named submodules.
