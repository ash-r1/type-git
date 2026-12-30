---
'type-git': patch
---

Document the option combinations Git accepts but ignores without an error: `checkout`'s `createReflog` when no branch is created, `guess` with branch creation or `track` in `checkout` and `switch`, options that `cherryPick`/`revert` ignore with `abort`/`quit` (and apply to the remaining commits with `continue`/`skip` unless the starting call set them, whose saved values win; Git before 2.48 refuses `strategy` with all four), `revert`'s `edit` with `noCommit`, `tagCreate`'s `cleanup` on a lightweight tag, and `push`'s `setUpstream` when no branch is pushed or with deletions (an up-to-date branch still gets its upstream).
