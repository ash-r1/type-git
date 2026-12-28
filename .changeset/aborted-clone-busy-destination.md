---
'type-git': patch
---

An aborted `clone` or `init` rejects with the `Aborted` error even when the directory it created
cannot be removed right away. On Windows, aborting `clone` with `recurseSubmodules` failed with
`EBUSY` (Node and Bun) or a sharing violation (Deno) instead, and left the half-cloned directory
behind, because the submodules' `git clone` processes, which are ended a moment after Git itself,
still held files in it open. The removal is now retried for about three seconds, on every
platform, when it fails with an error that can pass (busy, permission denied, not empty or too
many open files); if it still fails, the destination is left in place and the call rejects with
`Aborted` all the same.
