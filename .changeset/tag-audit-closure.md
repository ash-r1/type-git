---
'type-git': patch
---

`repo.tag.create()` now refuses a tag name that Git refuses in every repository (empty, starting with `-`, `HEAD`, or an invalid `refs/tags/<name>` such as `a..b`) and a `cleanup` mode other than `strip`, `verbatim` and `whitespace`. `repo.tag.delete()` refuses a name that can never name a tag, and `repo.tag.list()` checks `sort` as a ref-filter sort key, as `repo.branch.list()` already does.

The strict `tag` now matches Git 2.55.0 in more places. In types and at runtime, it checks the new tag name (also after `-n-1`, which does not select list mode), every name given to `-d` or `-v`, an empty operand outside list mode, and the same tag named twice with `-d`. At runtime, it also checks `--sort` keys in every mode and `--format` in list and verify modes. The tag audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.
