---
'type-git': patch
---

`fetch()` and `push()` without `porcelain` cost the compiler less again: their overload without
`porcelain` comes first, so a common call checks its options once, and the three rules that refuse
`porcelain` with submodule recursion are one rule. The refused combinations and the result types
are unchanged.
