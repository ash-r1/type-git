---
"type-git": patch
---

Rules that depend on whether an option is given now treat an empty list as not given, as Git does with a count of 0 after a `--no-` form. This applies to strict `command()` (a repeatable flag reset by its negation, such as `show-ref -q --no-quiet --verify`) and to the light option checks: `push({ deleteRefs: true, refspec: [] })` is now refused like a delete without refs, and `push({ all: true, refspec: [] })`, `push({ mirror: true, refspec: [] })` and `fetch({ all: true, refspec: [] })` are no longer refused as combining a mode with refspecs.
