---
"type-git": patch
---

`inheritEnv` (context, runner and open options) and the LFS mode (`openRepo(..., { lfs })` and
`setLfsMode`) are checked when they are given: a value of another shape, such as
`{ remove: 'NAME' }` or `{ skipSmudge: 'true' }`, is refused with `GitArgumentError` before any
process starts instead of being read as a default. The arrays and objects are copied, so a later
change to them has no effect.
