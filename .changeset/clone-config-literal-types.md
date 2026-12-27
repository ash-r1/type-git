---
'type-git': patch
---

Refuse literal clone `--config` parameters that Git cannot use in the strict API's types. Each key
must be a valid configuration key, `clone.defaultRemoteName` needs a value,
`clone.rejectShallow` and `clone.filterSubmodules` need Git booleans, and without `--origin` the
last `clone.defaultRemoteName` must be a valid remote name. Git refuses these parameters, for
example with "error: invalid key: a.1b" or "fatal: 'a b' is not a valid remote name"; the runtime
check already refused them. Wide strings stay runtime inputs.
