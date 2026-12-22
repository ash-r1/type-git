---
"type-git": patch
---

Add the remaining submodule options. `submoduleUpdate` accepts `requireInit` (`--require-init`, implies `init`, and also satisfies the `init` requirement of `filter`), `depth` (`--depth`, a negative depth is refused), `jobs` (`--jobs`), `dissociate` (`--dissociate`) and `refFormat` (`--ref-format`, Git 2.47+). `submoduleAdd` accepts `dissociate` and `refFormat`. `submoduleStatus` accepts `cached` (`--cached`). `submoduleSummary` accepts `cached` (`--cached`, cannot be combined with `files`) and `forStatus` (`--for-status`).
