---
'type-git': patch
---

`clone`, `fetch`, `submoduleUpdate`, `cherryPick` and `revert` accept only numbers that mean the
same on every Git build, and start no Git process to learn which build runs (behavior change).
A value that some builds read differently is refused with `GitArgumentError` before Git runs: a
`depth` past 2147483647 (a 32-bit `atoi` reads it otherwise), a `mainline` or size whose reading
depends on the width of `long` (such as `mainline: 2147483648`), and a negative size such as
`blob:limit=-0`, which some builds read as a size and others refuse. Before, the light API probed the installed Git (`clone --depth` into a
temporary file, `pack-objects --max-pack-size=-0 -h`, `version --build-options`) and accepted the
value when that build did. `type-git/strict` keeps its probes.
