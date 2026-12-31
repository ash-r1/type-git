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

The other numeric options with this check (`deepen`, `depth` and `jobs` of `fetch` and `pull`,
`jobs` of `clone`, `maxCount` and `skip` of `log`, `context`, `renameLimit` and `abbrev` of
`diff`, `abbrev` of `lsTree`, `limit` of `lfsLocks`) also accept only integers from -2147483648 to
2147483647, the range of a C `int` that every build reads alike; before, any safe integer passed,
and Git read a larger one according to its build (`fetch({ deepen: 4294967297 })` deepened by 1
on some and failed on others).

The error for a value that a common 64-bit build accepts but another build refuses names that
build (for example `blob:limit=4g` and "a 32-bit C long"). `init({ shared })` also refuses a mode
outside the range of a C `int` (such as `2 ** 32 + 0o660`), which a 64-bit `long` cuts to its low
32 bits and a 32-bit one saturates.
