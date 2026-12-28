---
'type-git': patch
---

`rebase()` now refuses at compile time, as it already did at runtime, an apply option (`apply` or `whitespace`) together with an option that makes Git choose the merge backend: `root` without `onto`, `reapplyCherryPicks` without `keepBase`, or `ignoreWhitespace` without `apply` next to `whitespace`. Git refuses these with "requires the merge backend" or "apply options and merge options cannot be used together". The runtime error now names the specific rule (for example `rebase.apply-root-without-onto`, formerly `rebase.apply-implied-merge`).

A variable of a wide type for one of these options, such as `boolean`, `string` or `boolean | undefined` (`{ apply: flag, root: true }`, `{ reapplyCherryPicks: r, apply: true }`), no longer compiles, because the types cannot tell whether it turns the option on; narrow it first. So does spreading a variable annotated with the option type (`const base: RebaseOpts = ...`) and adding a key that a rule pairs with one of its options, such as `{ ...base, apply: true }`, since every option of `base` may then be set.
