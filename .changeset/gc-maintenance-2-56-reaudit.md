---
'type-git': patch
---

Audit `gc`, `maintenance run` and `maintenance is-needed` against Git 2.56.1 again. Their option
tables and task names are unchanged. Git 2.56 runs the repack and prune of `gc` through the
object database, and under `maintenance run --auto` runs the pre-auto-gc hook once before the
first task that needs work; both depend on the repository and are left to Git. The native gc
and maintenance corpora run on Git 2.56.1 and count a usage printed with exit 0 as a help exit.
