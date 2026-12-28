---
'type-git': patch
---

New compile-time refusal of a value Git refuses: strict `command()` refuses literal clone `--config` parameters that Git cannot use. Each key
must be a valid configuration key, `clone.defaultRemoteName` needs a value,
`clone.rejectShallow` and `clone.filterSubmodules` need Git booleans, and without `--origin` the
last `clone.defaultRemoteName` must be a valid remote name. Git refuses these parameters, for
example with "error: invalid key: a.1b" or "fatal: 'a b' is not a valid remote name"; the runtime
check already refused them. A template is checked only by the key before its first `=` when that key is literal (`noDot=${string}` is refused); other wide strings stay runtime inputs.
