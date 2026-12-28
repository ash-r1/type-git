---
'type-git': patch
---

Option combinations that `grep()`, `grepFiles()`, `describe()`, `stashShow()` and `submoduleSummary()` refused only at runtime are now refused at compile time as well, by the same rules: `cached` with `untracked`, `revs` with `cached` or `untracked`, `recurseSubmodules` with `untracked`, `excludeStandard` without `untracked`, `onlyMatching` with `invertMatch` (grep); `contains` with `long`, `dirty`, `broken`, `abbrev`, `candidates`, `exactMatch`, `firstParent` or `tags`, `contains` with `all` and `match` or `exclude` (describe); `includeUntracked` with `onlyUntracked` (stashShow); `cached` with `files` (submoduleSummary). The runtime errors now name the rule, such as `grep.cached-untracked`. `describe()` still refuses `dirty` or `broken` together with a commit only at runtime, because the commit is a separate argument, and `abbrev: 0` with `long` only at runtime, because a number type cannot leave out 0.

A variable of a wide type for one of these options, such as `boolean`, `string`, `string[]` or `number | undefined` (`{ cached: flag, untracked: true }`, `{ contains: true, abbrev: n }`), no longer compiles, because the types cannot tell whether it turns the option on; narrow it first.

The same holds for spreading a variable annotated with the option type (such as `const base: GrepOpts = ...`) and adding a key that a rule pairs with one of its options, such as `{ ...base, untracked: true }`: every option of `base` may then be set, so the call no longer compiles. This applies to `grep()`, `grepFiles()`, `describe()`, `stashShow()` and `submoduleSummary()`.
