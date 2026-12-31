---
'type-git': patch
---

`diff()` checks the options of a call without `nameOnly` or `nameStatus` once: the overloads that
return the output as printed come first, so the common call no longer fails the `nameOnly` and
`nameStatus` overloads before it matches. The refusals and the result types are unchanged.

A call whose options are typed `any` now matches the overload that returns the output as printed
(`DiffOutput`) rather than the one for `nameOnly` (`string[]`).
