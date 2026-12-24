---
"type-git": patch
---

`inheritEnv` (context, runner and open options) and the LFS mode (`openRepo(..., { lfs })` and
`setLfsMode`) are checked when they are given: a value of another shape, such as
`{ remove: 'NAME' }` or `{ skipSmudge: 'true' }`, is refused with `GitArgumentError` before any
process starts instead of being read as a default. `pathPrefix` (and the runner's `configOverrides`) must
be an array of strings and `localizedMessages` a boolean (`null` is still read as unset), so a single string is no longer split into characters. An
`inheritEnv` object is read for `add` and `remove` whatever its prototype. The arrays and objects are copied, so a later
change to them has no effect. An `inheritEnv`
predicate that returns something other than a boolean (such as an async function's Promise, which
was read as true for every variable) makes the command fail with `GitArgumentError`.
