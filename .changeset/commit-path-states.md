---
'type-git': patch
---

`CommitOpts` costs the compiler and the editor less: the states of `include`, `only`, `all`,
`paths`, `pathspecFromFile` and `pathspecFileNul` that the rules of `commit()` allow are written out
as one union of eight states (`CommitPathStates`), instead of expanding those five rules one by one,
which multiplied the members of the option type to 288 (now 64). The accepted options, including
values typed `boolean` or `string | undefined`, the result types and the run-time checks are
unchanged. A type error from these rules now names the members of `CommitPathStates`; `paths`
with `all`, or with a nonempty `pathspecFromFile`, is reported at the element of `paths` ("Type
'string' is not assignable to type 'never'") instead of saying that the list must be empty.
