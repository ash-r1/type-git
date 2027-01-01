---
'type-git': patch
---

`lfsPrune` now returns what Git LFS reports instead of `void`: `localObjects`, `retained` and
`pruned` (with `dryRun`, the objects that would go, plus their size as `prunedSize`), and with
`verifyRemote` the `verifiedWithRemote` and `notOnRemote` counts. This lets a caller count with
`dryRun: true, verifyRemote: true` before it deletes anything. The summary is read from both the
Git LFS 2.x and 3.x output. A count Git LFS does not print is `undefined` rather than guessed:
with `dryRun` and `verbose` the object list replaces the count line, and output with no summary
leaves every count `undefined`. A run that prints nothing (no local object) counts 0.

New options `noVerifyRemote` (`--no-verify-remote`) and `noVerifyUnreachable`
(`--no-verify-unreachable`, Git LFS 3.5 or later) override `lfs.pruneverifyremotealways` and
`lfs.pruneverifyunreachablealways`. `verifyRemote` with `noVerifyRemote` is refused, as Git LFS
refuses it. The documentation now says what a prune keeps by default, that it takes "pushed"
from the remote-tracking refs without asking the server, and which options need Git LFS 3.0 or
3.5.
