---
'type-git': patch
---

The option types of the light API now accept an explicit `undefined` for their optional options,
so projects that enable `exactOptionalPropertyTypes` can pass `{ author: maybeAuthor }` or
`{ signal: undefined }`. This covers the option types, the keys that constraint rules narrow,
the keys that select an overload (an explicit `undefined` picks the same overload and return
type as a key left out), and the context and adapter options. At run time an option given as
`undefined` was already treated as an option not given; tests now check this for the option
samples of the priority commands and for the context, `openRepo` and execution options, and a
type test checks every exported option type under the setting. Keys that exclude each other
still refuse a value, and projects without the setting see no change.
