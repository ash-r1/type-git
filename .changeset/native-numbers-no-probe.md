---
'type-git': patch
---

`clone`, `fetch`, `submoduleUpdate`, `cherryPick` and `revert` start no Git process to learn how
the installed Git reads numbers (behavior change). A value that some Git build refuses or reads
differently is refused with `GitArgumentError` before Git runs, even where the installed Git
accepts it: a `depth` or `mainline` outside 1 to 2147483647 (a 64-bit `long` narrows 4294967297
to 1 where a 32-bit one saturates it), a filter size of 4 GiB or more (`blob:limit=4g`,
`tree:4294967296`), which a 32-bit `long` cannot hold, and a negative size such as
`blob:limit=-0`, which some builds read as 0 and others refuse. Pass such a value with `raw()` or
`type-git/strict`. Before, the light API probed the installed Git (`clone --depth` into a
temporary file, `pack-objects --max-pack-size=-0 -h`, `version --build-options`) and accepted the
value when that build did. `type-git/strict` keeps its probes.
