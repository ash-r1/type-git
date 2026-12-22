---
'type-git': patch
---

Model the Git 2.56 mode rules of `add` and `branch` in the strict grammar. `add` refuses any two of
`-u`/`--update`, a final explicit `-A`/`--all` and `--resolved`, as Git 2.56 does. `branch` counts
`--delete-merged` as an action of its own and treats `--forked` as a listing filter, so either
combined with another action is refused and neither is mistaken for branch creation;
`--delete-merged` takes any number of name patterns, `--forked` repeats, and `--dry-run` requires
`--delete-merged`; an empty list for `--forked` or `--delete-merged` counts as not given. `add` is audited against Git 2.56.1 again; `branch` is audited except for an
empty `--delete-merged` value, which Git refuses after parsing and the strict grammar does not
refuse yet.
